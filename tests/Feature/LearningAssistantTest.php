<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class LearningAssistantTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_selected_material_is_sent_to_the_configured_provider(): void
    {
        $user = User::factory()->create();
        config(['services.assistant' => ['endpoint' => 'https://model.test/chat/completions', 'model' => 'tutor', 'key' => 'key']]);
        Http::fake(['model.test/*' => Http::response(['choices' => [['message' => ['content' => 'A leaf gives the prediction.']]]])]);
        $payload = ['source' => 'One paragraph', 'question' => 'Explain this'];
        $this->postJson('/api/workspace/assistant', $payload)->assertUnauthorized();
        $this->actingAs($user)->postJson('/api/workspace/assistant', $payload)->assertForbidden();
        $this->withHeader('X-Account-Id', (string) $user->id)->postJson('/api/workspace/assistant', [])->assertUnprocessable();
        Http::assertNothingSent();
        $this->postJson('/api/workspace/assistant', $payload + ['private' => 'Other notes'])->assertOk()->assertExactJson(['answer' => 'A leaf gives the prediction.']);
        Http::assertSent(fn (Request $request): bool => $request->hasHeader('Authorization', 'Bearer key') &&
            $request['model'] === 'tutor' && json_decode($request['messages'][1]['content'], true) === $payload);
    }

    public function test_missing_provider_and_upstream_errors_do_not_expose_credentials(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->withHeader('X-Account-Id', (string) $user->id);
        $payload = ['source' => 'One paragraph', 'question' => 'Explain'];
        Http::fake(['*' => Http::response(['error' => 'provider internal details'], 401)]);
        config(['services.assistant.endpoint' => null]);
        $this->postJson('/api/workspace/assistant', $payload)->assertStatus(503);
        Http::assertNothingSent();
        config(['services.assistant' => ['endpoint' => 'https://model.test/chat', 'model' => 'tutor', 'key' => null]]);
        $this->postJson('/api/workspace/assistant', $payload)->assertStatus(502)->assertDontSee('provider internal details');
    }
}
