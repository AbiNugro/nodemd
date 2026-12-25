<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private function changes(): array
    {
        $base = ['icon' => 'Book', 'color' => '#112233'];
        $note = $base + ['space' => 's1', 'parent' => 'c1', 'status' => 'Learning', 'tags' => ['ML'], 'favorite' => true, 'created' => 1, 'updated' => 2, 'opened' => 0, 'position' => 42];

        return [
            'revision' => 0, 'preferences' => ['theme' => 'Dark', 'name' => 'Reader'],
            'changes' => [
                'spaces' => [$base + ['id' => 's1', 'name' => 'Science']],
                'categories' => [$base + ['id' => 'c1', 'name' => 'AI', 'space' => 's1', 'parent' => '']],
                'notes' => [$note + ['id' => 'n1', 'name' => 'First', 'body' => "  indented\r\n\n"], $note + ['id' => 'n2', 'name' => 'Second', 'body' => '']],
                'tags' => [$base + ['id' => 't1', 'name' => 'ML']],
                'edges' => [['id' => 'e1', 'from' => 'n1', 'to' => 'n2', 'type' => 'Prerequisite']],
            ],
        ];
    }

    public function test_study_progress_is_private_and_follows_its_source(): void
    {
        [$owner, $other] = User::factory()->count(2)->create();
        $patch = $this->changes();
        $card = ['id' => 'q1', 'note_id' => 'n1', 'front' => 'Question?', 'back' => 'Answer', 'rating' => 'Good', 'due' => 86401000, 'last_review' => 1000, 'interval_days' => 1, 'reviews' => 1];
        $session = ['id' => 'r1', 'space' => 's1', 'kind' => 'Review', 'started' => 100, 'ended' => 1000, 'seconds' => 1, 'again' => 0, 'hard' => 0, 'good' => 1, 'easy' => 0];
        $patch['changes']['cards'] = [$card];
        $patch['changes']['sessions'] = [$session];
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $this->patchJson('/api/workspace', $patch)->assertOk();
        $this->patchJson('/api/workspace', $patch)->assertConflict();
        $this->getJson('/api/workspace')->assertJson(['data' => ['cards' => [$card], 'sessions' => [$session]]]);

        $this->actingAs($other)->withHeader('X-Account-Id', (string) $other->id);
        $this->patchJson('/api/workspace', ['revision' => 0, 'changes' => ['cards' => [$card]]])->assertUnprocessable();
        $this->patchJson('/api/workspace', ['revision' => 0, 'changes' => ['sessions' => [$session]]])->assertUnprocessable();
        $this->patchJson('/api/workspace', $this->changes())->assertOk();
        $this->getJson('/api/workspace')->assertJsonPath('data.cards', [])->assertJsonPath('data.sessions', []);

        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $card['rating'] = 'Invalid';
        $session['ended'] = 0;
        $this->patchJson('/api/workspace', ['revision' => 1, 'changes' => ['cards' => [$card], 'sessions' => [$session]]])
            ->assertJsonValidationErrors(['changes.cards.0.rating', 'changes.sessions.0.ended']);
        $this->patchJson('/api/workspace', ['revision' => 1, 'remove' => ['notes' => ['n1', 'n2'], 'edges' => ['e1']]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonPath('data.cards', [])->assertJsonCount(1, 'data.sessions');
        $this->patchJson('/api/workspace', ['revision' => 2, 'remove' => ['spaces' => ['s1'], 'categories' => ['c1']]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonPath('data.sessions', []);
    }

    public function test_file_order_preferences_are_validated_and_saved_without_changing_notes(): void
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $this->patchJson('/api/workspace', $this->changes())->assertOk();
        $settings = ['fileSort' => 'Manual', 'fileOrder' => ['n2', 'n1']];
        $this->patchJson('/api/workspace', ['revision' => 1, 'preferences' => $settings])->assertOk();
        $this->getJson('/api/workspace')->assertJson(['revision' => 1, 'preferences' => $settings]);
        $this->patchJson('/api/workspace', ['revision' => 1, 'preferences' => ['fileSort' => 'unknown', 'fileOrder' => ['bad/path']]])
            ->assertJsonValidationErrors(['preferences.fileSort', 'preferences.fileOrder.0']);
    }

    public function test_attachments_are_private_and_require_valid_paths_and_content(): void
    {
        [$owner, $other] = User::factory()->count(2)->create();
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $patch = $this->changes();
        $file = base64_encode('A private handout');
        $attachment = ['id' => 'a1', 'space' => 's1', 'parent' => 'c1', 'name' => 'Notes.txt', 'file' => $file];
        foreach ([['parent' => 'unknown'], ['name' => '../out.txt'], ['name' => 'unsafe.html'], ['file' => '%%%']] as $invalid) {
            $patch['changes']['attachments'] = [$invalid + $attachment];
            $this->patchJson('/api/workspace', $patch)->assertUnprocessable();
        }
        $patch['changes']['attachments'] = [$attachment];
        $this->patchJson('/api/workspace', $patch)->assertOk();
        $this->getJson('/api/workspace')->assertJsonMissingPath('data.attachments.0.file')->assertJsonPath('data.attachments.0.name', 'Notes.txt');
        $this->getJson('/api/workspace/attachments/a1')->assertExactJson(['file' => $file]);
        $this->actingAs($other)->withHeader('X-Account-Id', (string) $other->id)->getJson('/api/workspace/attachments/a1')->assertNotFound();
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        unset($attachment['file']);
        $attachment['parent'] = '';
        $this->patchJson('/api/workspace', ['revision' => 1, 'changes' => ['attachments' => [['id' => 'missing'] + $attachment]]])->assertUnprocessable();
        $this->patchJson('/api/workspace', ['revision' => 1, 'changes' => ['attachments' => [$attachment]]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonPath('data.attachments.0.parent', '');
        $this->getJson('/api/workspace/attachments/a1')->assertExactJson(['file' => $file]);
        $this->patchJson('/api/workspace', ['revision' => 2, 'remove' => ['attachments' => ['a1']]])->assertOk();
        $this->getJson('/api/workspace/attachments/a1')->assertNotFound();
    }

    public function test_pdf_files_load_on_demand_and_annotation_edits_preserve_private_files(): void
    {
        [$owner, $other] = User::factory()->count(2)->create();
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $patch = $this->changes();
        $doc = ['id' => 'pdf1', 'note_id' => 'n1', 'filename' => 'source.pdf', 'annotations' => []];
        $file = base64_encode("%PDF-1.7\n%%EOF");
        $patch['changes']['documents'] = [$doc + ['file' => base64_encode('not a PDF')]];
        $this->patchJson('/api/workspace', $patch)->assertUnprocessable();
        $patch['changes']['documents'] = [$doc + ['file' => $file]];
        $this->patchJson('/api/workspace', $patch)->assertOk();
        $this->getJson('/api/workspace')->assertJsonMissingPath('data.documents.0.file');
        $doc['annotations'][] = ['id' => 'mark1', 'page' => 1, 'quote' => 'A leaf', 'comment' => '', 'color' => 'green', 'rects' => [[0.1, 0.1, 0.2, 0.04]]];
        $this->patchJson('/api/workspace', ['revision' => 1, 'changes' => ['documents' => [$doc]]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonPath('data.documents.0.annotations.0.quote', 'A leaf');
        $this->getJson('/api/workspace/documents/pdf1')->assertExactJson(['file' => $file]);
        $doc['annotations'][0]['rects'][0][2] = 9;
        $this->patchJson('/api/workspace', ['revision' => 2, 'changes' => ['documents' => [$doc]]])->assertUnprocessable();
        $this->actingAs($other)->withHeader('X-Account-Id', (string) $other->id)->getJson('/api/workspace/documents/pdf1')->assertNotFound();
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $this->patchJson('/api/workspace', ['revision' => 2, 'remove' => ['notes' => ['n1'], 'edges' => ['e1']]])->assertOk();
        $this->getJson('/api/workspace/documents/pdf1')->assertNotFound();
    }

    public function test_guests_are_denied(): void
    {
        $this->getJson('/api/workspace/notes/n1/versions')->assertUnauthorized();
        $this->getJson('/api/workspace')->assertUnauthorized();
        $this->patchJson('/api/workspace', [])->assertUnauthorized();
    }

    public function test_empty_workspace_can_save_preferences_create_first_space_and_clear_it(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->withHeader('X-Account-Id', (string) $user->id);
        $this->patchJson('/api/workspace', ['revision' => 0, 'preferences' => ['theme' => 'Dark']])->assertOk()->assertJsonPath('revision', 0);
        $this->patchJson('/api/workspace', ['revision' => 0, 'changes' => ['spaces' => $this->changes()['changes']['spaces']]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonCount(1, 'data.spaces')->assertJsonCount(0, 'data.notes');
        $this->patchJson('/api/workspace', ['revision' => 1, 'remove' => ['spaces' => ['s1']]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonPath('data.spaces', [])->assertJsonPath('preferences.theme', 'Dark');
    }

    public function test_workspace_round_trip_and_stale_revision(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->withHeader('X-Account-Id', (string) $user->id);
        $this->patchJson('/api/workspace', $this->changes())->assertOk()->assertJsonPath('revision', 1);
        $this->patchJson('/api/workspace', $this->changes())->assertConflict();
        $this->getJson('/api/workspace')->assertOk()->assertJsonPath('preferences.theme', 'Dark')
            ->assertJsonPath('data.notes.0.body', "  indented\r\n\n")->assertJsonPath('data.notes.1.body', '')
            ->assertJsonPath('data.notes.0.tags.0', 'ML')->assertJsonPath('data.edges.0.type', 'Prerequisite');
        $this->patchJson('/api/workspace', ['revision' => 1, 'remove' => ['notes' => ['n1'], 'edges' => ['e1']]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonCount(1, 'data.notes')->assertJsonCount(0, 'data.edges');
    }

    public function test_markdown_extensions_survive_reload_and_old_notes_default_to_md(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->withHeader('X-Account-Id', (string) $user->id);
        $patch = $this->changes();
        $patch['changes']['notes'][0]['extension'] = 'MarkDown';

        $this->patchJson('/api/workspace', $patch)->assertOk();

        $this->getJson('/api/workspace')->assertOk()
            ->assertJsonPath('data.notes.0.extension', 'MarkDown')
            ->assertJsonPath('data.notes.1.extension', 'md');
    }

    public function test_non_markdown_extension_returns_422_without_saving_the_workspace(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->withHeader('X-Account-Id', (string) $user->id);
        $patch = $this->changes();
        $patch['changes']['notes'][0]['extension'] = 'md/extra.txt';

        $this->patchJson('/api/workspace', $patch)->assertUnprocessable()
            ->assertJsonValidationErrors('changes.notes.0.extension');

        $this->getJson('/api/workspace')->assertJsonPath('data', null);
    }

    public function test_reading_and_settings_do_not_create_content_conflicts(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->withHeader('X-Account-Id', (string) $user->id);
        $this->patchJson('/api/workspace', $this->changes())->assertOk();
        $this->patchJson('/api/workspace', [
            'revision' => 1,
            'preferences' => ['name' => 'Second name', 'tabs' => ['n1']],
            'activity' => [['id' => 'n1', 'opened' => 10, 'position' => 360]],
        ])->assertOk()->assertJsonPath('revision', 1);
        $this->assertSame('Second name', $user->refresh()->name);
        $this->getJson('/api/workspace')->assertJsonPath('data.notes.0.position', 360)
            ->assertJsonPath('preferences.tabs.0', 'n1')->assertJsonPath('preferences.theme', 'Dark');
        $this->patchJson('/api/workspace', ['revision' => 1, 'remove' => ['notes' => ['n1']]])->assertUnprocessable();
        $this->getJson('/api/workspace')->assertJsonCount(2, 'data.notes');
    }

    public function test_accounts_can_use_the_same_ids_without_accessing_each_other(): void
    {
        [$one,$two] = User::factory()->count(2)->create();
        $this->actingAs($one)->withHeader('X-Account-Id', (string) $one->id)->patchJson('/api/workspace', $this->changes())->assertOk();
        $this->actingAs($two)->patchJson('/api/workspace', $this->changes())->assertForbidden();
        $this->withHeader('X-Account-Id', (string) $two->id)->getJson('/api/workspace')->assertJsonPath('data', null);
        $other = $this->changes();
        $other['changes']['notes'][0]['name'] = 'Private';
        $this->patchJson('/api/workspace', $other)->assertOk();
        $this->actingAs($one)->withHeader('X-Account-Id', (string) $one->id)->getJson('/api/workspace')->assertJsonPath('data.notes.0.name', 'First');
    }

    public function test_learning_activity_keeps_previous_visits_without_counting_scrolls_or_leaking_across_accounts(): void
    {
        $this->freezeTime();
        [$owner, $other] = User::factory()->count(2)->create();
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $input = $this->changes();
        $yesterday = now()->subDay()->getTimestampMs();
        $input['changes']['notes'][0]['opened'] = $yesterday;
        $this->patchJson('/api/workspace', $input)->assertOk();
        $visit = ['id' => 'n1', 'position' => 42, 'opened' => $yesterday];
        $this->patchJson('/api/workspace', ['revision' => 1, 'activity' => [$visit]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonCount(0, 'visits');
        $visit['opened'] = now()->getTimestampMs();
        $this->patchJson('/api/workspace', ['revision' => 1, 'activity' => [$visit]])->assertJsonPath('revision', 1);
        $this->getJson('/api/workspace')->assertJsonCount(1, 'visits')->assertJsonPath('visits.0.opened', $yesterday)
            ->assertJsonPath('data.notes.0.opened', $visit['opened']);
        $this->actingAs($other)->withHeader('X-Account-Id', (string) $other->id)->patchJson('/api/workspace', $input)->assertOk();
        $this->getJson('/api/workspace')->assertJsonCount(0, 'visits');
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $note = $input['changes']['notes'][0];
        $note['opened'] = $visit['opened'] + 100;
        $note['status'] = 'Understood';
        $this->patchJson('/api/workspace', ['revision' => 1, 'changes' => ['notes' => [$note]]])->assertOk();
        $this->getJson('/api/workspace')->assertJsonCount(2, 'visits');
        $this->travel(9)->days();
        $this->getJson('/api/workspace')->assertJsonCount(0, 'visits');
        $this->patchJson('/api/workspace', ['revision' => 2, 'remove' => ['notes' => ['n1'], 'edges' => ['e1']]])->assertOk();
        $this->assertDatabaseCount('note_visits', 0);
    }

    public function test_note_versions_are_private_and_only_archive_committed_title_or_body_changes(): void
    {
        [$owner, $other] = User::factory()->count(2)->create();
        $url = '/api/workspace/notes/n1/versions';
        $this->actingAs($owner)->withHeader('X-Account-Id', (string) $owner->id);
        $this->patchJson('/api/workspace', $this->changes())->assertOk();
        $note = $this->changes()['changes']['notes'][0];
        $note['favorite'] = false;
        $this->patchJson('/api/workspace', ['revision' => 1, 'changes' => ['notes' => [$note]]])->assertOk();
        $this->getJson($url)->assertExactJson([]);

        $note['body'] = 'New body';
        $this->patchJson('/api/workspace', ['revision' => 1, 'changes' => ['notes' => [$note]]])->assertConflict();
        $this->patchJson('/api/workspace', ['revision' => 2, 'changes' => ['notes' => [$note]], 'remove' => ['spaces' => ['s1']]])->assertUnprocessable();
        $this->getJson($url)->assertExactJson([]);
        $this->patchJson('/api/workspace', ['revision' => 2, 'changes' => ['notes' => [$note]]])->assertOk();
        $version = $this->getJson($url)->assertJsonCount(1)->assertJsonMissingPath('0.body')->json('0.id');
        $this->getJson("$url/$version")->assertJsonPath('body', "  indented\r\n\n")->assertJsonPath('name', 'First');
        $this->getJson("/api/workspace/notes/n2/versions/$version")->assertNotFound();

        $this->actingAs($other)->getJson($url)->assertForbidden();
        $this->withHeader('X-Account-Id', (string) $other->id)->patchJson('/api/workspace', $this->changes())->assertOk();
        $this->getJson($url)->assertExactJson([]);
        $this->getJson("$url/$version")->assertNotFound();
    }

    public function test_only_thirty_versions_are_retained_until_permanent_deletion(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->withHeader('X-Account-Id', (string) $user->id);
        $this->patchJson('/api/workspace', $this->changes())->assertOk();
        $note = $this->changes()['changes']['notes'][0];
        for ($revision = 1; $revision <= 31; $revision++) {
            $note['name'] = "Title $revision";
            $this->patchJson('/api/workspace', ['revision' => $revision, 'changes' => ['notes' => [$note]]])->assertOk();
        }
        $this->getJson('/api/workspace/notes/n1/versions')->assertJsonCount(30)
            ->assertJsonPath('0.name', 'Title 30')->assertJsonPath('29.name', 'Title 1');
        $this->assertDatabaseCount('note_versions', 30);
        $this->patchJson('/api/workspace', ['revision' => 32, 'remove' => ['notes' => ['n1'], 'edges' => ['e1']]])->assertOk();
        $this->assertDatabaseCount('note_versions', 0);
    }

    public function test_invalid_hierarchy_and_dangling_links_are_atomic(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->withHeader('X-Account-Id', (string) $user->id);
        $data = $this->changes();
        $data['changes']['categories'][0]['parent'] = 'c1';
        $this->patchJson('/api/workspace', $data)->assertUnprocessable();
        $data = $this->changes();
        $data['changes']['edges'][0]['to'] = 'missing';
        $this->patchJson('/api/workspace', $data)->assertUnprocessable();
        $this->getJson('/api/workspace')->assertJsonPath('revision', 0);
    }
}
