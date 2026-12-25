<?php

namespace App\Services;

use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WorkspaceStore
{
    private const TABLES = [
        'spaces' => 'spaces', 'categories' => 'categories', 'tags' => 'tags',
        'notes' => 'notes', 'edges' => 'relationships', 'cards' => 'flashcards', 'sessions' => 'study_sessions',
        'documents' => 'pdf_documents',
        'attachments' => 'attachments',
    ];

    private function rows(Workspace $workspace, string $table): Builder
    {
        return DB::table($table)->where('workspace_id', $workspace->id);
    }

    public function load(User $user): array
    {
        return DB::transaction(function () use ($user) {
            $workspace = $user->workspace()->sharedLock()->first();
            if (! $workspace) {
                return ['data' => null, 'revision' => 0, 'preferences' => null];
            }
            $data = [];
            foreach (self::TABLES as $key => $table) {
                $columns = match ($key) {
                    'documents' => ['id', 'note_id', 'filename', 'annotations'],
                    'attachments' => ['id', 'space', 'parent', 'name'],
                    default => ['*'],
                };
                $data[$key] = $this->rows($workspace, $table)->orderBy('sort_index')->get($columns)->map(function ($row) use ($key) {
                    $item = Arr::except((array) $row, ['workspace_id', 'sort_index']);
                    if ($key === 'documents') {
                        $item['annotations'] = json_decode($item['annotations'], true, flags: JSON_THROW_ON_ERROR);
                    }
                    if (in_array($key, ['spaces', 'tags'], true)) {
                        $item += ['space' => '', 'parent' => ''];
                    }
                    if ($key === 'notes') {
                        $item['favorite'] = (bool) $item['favorite'];
                    }

                    return $item;
                })->all();
            }
            $names = array_column($data['tags'], 'name', 'id');
            $tags = [];
            foreach ($this->rows($workspace, 'note_tag')->orderBy('sort_index')->get() as $pivot) {
                $tags[$pivot->note_id][] = $names[$pivot->tag_id];
            }
            foreach ($data['notes'] as &$note) {
                $note['tags'] = $tags[$note['id']] ?? [];
            }

            $visits = $this->rows($workspace, 'note_visits')
                ->where('opened', '>=', now()->subDays(8)->getTimestampMs())
                ->get(['note_id as id', 'opened']);

            return ['data' => $data, 'revision' => $workspace->revision, 'preferences' => $workspace->preferences, 'visits' => $visits];
        });
    }

    public function apply(User $user, array $patch): int
    {
        return DB::transaction(function () use ($user, $patch) {
            // Lock the account first so two simultaneous first visits cannot both initialize it.
            $account = User::query()->lockForUpdate()->findOrFail($user->id);
            $workspace = $account->workspace()->firstOrCreate();
            $changes = $patch['changes'] ?? [];
            $remove = $patch['remove'] ?? [];
            $this->rememberVisits($workspace, [...($changes['notes'] ?? []), ...($patch['activity'] ?? [])]);
            if ($changes || $remove) {
                abort_if($workspace->revision !== (int) $patch['revision'], 409, 'Workspace changed in another tab. Export your changes before reloading.');
                $this->persist($workspace, $changes, $remove);
                $this->checkGraph($workspace);
                $workspace->revision++;
            }
            // Navigation and scroll state should not invalidate an editor in another tab.
            foreach ($patch['activity'] ?? [] as $visit) {
                $this->rows($workspace, 'notes')->where('id', $visit['id'])->update([
                    'opened' => $visit['opened'],
                    'position' => $visit['position'],
                ]);
            }
            if (isset($patch['preferences'])) {
                $workspace->preferences = array_replace($workspace->preferences ?? [], $patch['preferences']);
                if (isset($patch['preferences']['name'])) {
                    $account->name = $patch['preferences']['name'];
                    $account->save();
                }
            }
            $workspace->save();

            // A metadata-only request must never promote an outdated client snapshot.
            return $changes || $remove ? $workspace->revision : (int) $patch['revision'];
        }, 3);
    }

    /** @param  list<array{id: string, opened?: int}>  $updates */
    private function rememberVisits(Workspace $workspace, array $updates): void
    {
        if (! $updates) {
            return;
        }
        // The newest visit stays on the note. Archive it only when another opening replaces it.
        $cutoff = now()->subDays(8)->getTimestampMs();
        $next = array_column($updates, 'opened', 'id');
        $previous = $this->rows($workspace, 'notes')->whereIn('id', array_keys($next))
            ->whereBetween('opened', [$cutoff, now()->getTimestampMs()])
            ->get(['id', 'opened']);
        $visits = [];
        foreach ($previous as $note) {
            if (isset($next[$note->id]) && $note->opened !== (int) $next[$note->id]) {
                $visits[] = ['workspace_id' => $workspace->id, 'note_id' => $note->id, 'opened' => $note->opened];
            }
        }
        if ($visits) {
            $this->rows($workspace, 'note_visits')->where('opened', '<', $cutoff)->delete();
            DB::table('note_visits')->upsert($visits, ['workspace_id', 'note_id', 'opened'], ['opened']);
        }
    }

    private function persist(Workspace $workspace, array $changes, array $remove): void
    {
        foreach (self::TABLES as $key => $table) {
            if (! empty($remove[$key])) {
                $this->rows($workspace, $table)->whereIn('id', $remove[$key])->delete();
            }
            if (empty($changes[$key])) {
                continue;
            }
            if ($key === 'notes') {
                $this->archiveVersions($workspace, $changes[$key]);
            }
            if (in_array($key, ['cards', 'sessions', 'documents', 'attachments'], true)) {
                [$parent, $column] = in_array($key, ['sessions', 'attachments'], true) ? ['spaces', 'space'] : ['notes', 'note_id'];
                $references = array_unique(array_column($changes[$key], $column));
                $known = $this->rows($workspace, $parent)->whereIn('id', $references)->pluck('id')->all();
                if (array_diff($references, $known)) {
                    $this->invalid('A valid source in this workspace is required.');
                }
            }
            $sort = $this->rows($workspace, $table)->pluck('sort_index', 'id')->all();
            $next = $sort ? max($sort) + 1 : 0;
            $rows = [];
            foreach ($changes[$key] as $item) {
                $id = $item['id'];
                if (isset($rows[$id])) {
                    $this->invalid('Duplicate item ID.');
                }
                $row = ['workspace_id' => $workspace->id, 'sort_index' => $sort[$id] ?? $next++];
                if ($key === 'documents') {
                    $this->saveDocument($workspace, $item, $row['sort_index']);
                    $rows[$id] = true;

                    continue;
                }
                if ($key === 'attachments') {
                    if (! isset($item['file'])) {
                        if (! isset($sort[$id])) {
                            $this->invalid('Missing attachment file.');
                        }
                        $this->rows($workspace, $table)->where('id', $id)->update(Arr::only($item, ['parent', 'space', 'name']));
                        $rows[$id] = true;

                        continue;
                    }
                    $bytes = base64_decode($item['file'], true);
                    if ($bytes === false || $bytes === '' || strlen($bytes) > 10485760) {
                        $this->invalid('Choose a valid attachment up to 10 MB.');
                    }
                    unset($bytes);
                } elseif ($key !== 'cards' && $key !== 'sessions') {
                    $row['description'] = null;
                }
                if (in_array($key, ['spaces', 'tags'], true)) {
                    unset($item['space'],$item['parent']);
                }
                if (in_array($key, ['notes', 'categories'], true)) {
                    $row['deleted'] = 0;
                }
                if ($key === 'notes') {
                    unset($item['tags']);
                    $row += ['extension' => 'md', 'created' => 0, 'updated' => 0, 'opened' => 0, 'position' => 0];
                }
                $rows[$id] = array_replace($row, $item);
            }
            if ($key === 'documents') {
                continue;
            }
            if ($key === 'attachments') {
                $rows = array_filter($rows, 'is_array');
            }
            foreach (array_chunk($rows, $key === 'attachments' ? 1 : 100) as $batch) {
                DB::table($table)->upsert($batch, ['workspace_id', 'id']);
            }
        }
        if (! empty($changes['notes'])) {
            $ids = $this->rows($workspace, 'tags')->pluck('id', 'name')->all();
            $this->rows($workspace, 'note_tag')->whereIn('note_id', array_column($changes['notes'], 'id'))->delete();
            $pivots = [];
            foreach ($changes['notes'] as $note) {
                foreach (array_unique($note['tags']) as $index => $name) {
                    if (! isset($ids[$name])) {
                        $this->invalid('A note refers to an unknown tag.');
                    }
                    $pivots[] = ['workspace_id' => $workspace->id, 'note_id' => $note['id'], 'tag_id' => $ids[$name], 'sort_index' => $index];
                }
            }
            foreach (array_chunk($pivots, 500) as $batch) {
                DB::table('note_tag')->insert($batch);
            }
        }
    }

    /** @param array{id:string,note_id:string,filename:string,file?:string,annotations:list<array<string,mixed>>} $item */
    private function saveDocument(Workspace $workspace, array $item, int $sort): void
    {
        $target = $this->rows($workspace, 'pdf_documents')->where('id', $item['id']);
        $item['annotations'] = json_encode($item['annotations'], JSON_THROW_ON_ERROR);
        if (isset($item['file'])) {
            $bytes = base64_decode($item['file'], true);
            if ($bytes === false || strlen($bytes) > 10485760 || ! str_starts_with($bytes, '%PDF-') || ! str_contains(substr($bytes, -1024), '%%EOF')) {
                $this->invalid('Choose a valid PDF up to 10 MB.');
            }
        }
        if ($target->exists()) {
            $target->update($item);
        } elseif (isset($item['file'])) {
            DB::table('pdf_documents')->insert($item + ['workspace_id' => $workspace->id, 'sort_index' => $sort]);
        } else {
            $this->invalid('Missing PDF file.');
        }
    }

    public function document(User $user, string $document, bool $attachment = false): string
    {
        $file = $this->rows($user->workspace()->firstOrFail(), $attachment ? 'attachments' : 'pdf_documents')->where('id', $document)->value('file');
        abort_if($file === null, 404);

        return $file;
    }

    /** @param  list<array{id: string, name: string, body: string}>  $notes */
    private function archiveVersions(Workspace $workspace, array $notes): void
    {
        $pending = array_column($notes, null, 'id');
        $previous = $this->rows($workspace, 'notes')->whereIn('id', array_keys($pending))
            ->get(['id', 'name', 'body']);
        $versions = [];
        foreach ($previous as $note) {
            $next = $pending[$note->id] ?? null;
            if (! $next) {
                $this->invalid('Note IDs must match exactly.');
            }
            if ($note->name !== $next['name'] || $note->body !== $next['body']) {
                $versions[] = [
                    'workspace_id' => $workspace->id,
                    'note_id' => $note->id,
                    'name' => $note->name,
                    'body' => $note->body,
                    'archived_at' => now()->getTimestampMs(),
                ];
            }
        }
        if (! $versions) {
            return;
        }
        DB::table('note_versions')->insert($versions);
        $ranked = $this->rows($workspace, 'note_versions')
            ->whereIn('note_id', array_column($versions, 'note_id'))
            ->selectRaw('id, row_number() over (partition by note_id order by id desc) as version_number');
        $expired = DB::query()->fromSub($ranked, 'ranked')->where('version_number', '>', 30)->pluck('id');
        if ($expired->isNotEmpty()) {
            $this->rows($workspace, 'note_versions')->whereIn('id', $expired)->delete();
        }
    }

    public function versions(User $user, string $note, ?int $version): array
    {
        $workspace = $user->workspace()->firstOrFail();
        abort_unless($this->rows($workspace, 'notes')->where('id', $note)->exists(), 404);
        $query = $this->rows($workspace, 'note_versions')->where('note_id', $note);
        if ($version !== null) {
            $snapshot = $query->where('id', $version)->first(['id', 'name', 'body', 'archived_at']);
            abort_unless($snapshot, 404);

            return (array) $snapshot;
        }

        return $query->orderByDesc('id')->limit(30)->get(['id', 'name', 'archived_at'])->all();
    }

    // Validate the final graph inside the transaction, including rows omitted from the patch.
    private function checkGraph(Workspace $workspace): void
    {
        $spaces = $this->rows($workspace, 'spaces')->pluck('id')->all();
        $categories = $this->rows($workspace, 'categories')->get(['id', 'space', 'parent', 'deleted'])->keyBy('id')->all();
        $notes = $this->rows($workspace, 'notes')->get(['id', 'space', 'parent', 'deleted'])->keyBy('id')->all();
        $edges = $this->rows($workspace, 'relationships')->get(['id', 'from', 'to', 'type']);
        $tags = $this->rows($workspace, 'tags')->pluck('name', 'id')->all();
        $attachments = $this->rows($workspace, 'attachments')->get(['id', 'space', 'parent', 'name']);
        $paths = [];
        foreach ($attachments as $attachment) {
            $key = $attachment->space.'/'.$attachment->parent.'/'.$attachment->name;
            if (isset($paths[$key]) || ($attachment->parent !== '' && ($categories[$attachment->parent]->space ?? null) !== $attachment->space)) {
                $this->invalid('Choose a unique attachment name and a folder in this space.');
            }
            $paths[$key] = true;
        }
        $keys = array_merge($spaces, array_keys($categories), array_keys($notes), array_keys($tags), $edges->pluck('id')->all(), $attachments->pluck('id')->all(), $this->rows($workspace, 'pdf_documents')->pluck('id')->all());
        if (count(array_unique($keys)) !== count($keys) || count(array_unique($tags)) !== count($tags)) {
            $this->invalid('Use unique IDs and tag names.');
        }
        $known = array_fill_keys($spaces, true);
        foreach (array_merge(array_values($categories), array_values($notes)) as $item) {
            if (! isset($known[$item->space])) {
                $this->invalid('Space not found.');
            }
            $parent = $item->parent;
            $seen = [];
            while ($parent !== '') {
                $folder = $categories[$parent] ?? null;
                if (! $folder || isset($seen[$parent]) || $folder->space !== $item->space || (! $item->deleted && $folder->deleted)) {
                    $this->invalid('Invalid or circular category path.');
                }
                $seen[$parent] = true;
                $parent = $folder->parent;
            }
        }
        $seen = [];
        foreach ($edges as $edge) {
            $signature = $edge->from.':'.$edge->to.':'.$edge->type;
            if (isset($seen[$signature]) || $edge->from === $edge->to || ! isset($notes[$edge->from],$notes[$edge->to]) || $notes[$edge->from]->space !== $notes[$edge->to]->space) {
                $this->invalid('Relationships require two distinct notes in the same space.');
            }
            $seen[$signature] = true;
        }
    }

    private function invalid(string $message): never
    {
        throw ValidationException::withMessages(['workspace' => $message]);
    }
}
