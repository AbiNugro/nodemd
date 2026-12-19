<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class SessionTest extends TestCase
{
    use RefreshDatabase;

    public function test_registration_login_and_logout(): void
    {
        $credentials = ['email' => 'reader@example.test', 'password' => 'My new passphrase 123'];
        $this->get('/register')->assertOk();
        $this->post('/register', $credentials + ['name' => 'Reader', 'password_confirmation' => $credentials['password']])->assertRedirect('/');
        $user = User::sole();
        $this->assertAuthenticatedAs($user);
        $this->assertNotNull($user->workspace);
        $this->withHeader('X-Account-Id', (string) $user->id)->getJson('/api/workspace')
            ->assertOk()->assertJsonPath('revision', 0)
            ->assertJsonPath('data.spaces', [])->assertJsonPath('data.notes', [])
            ->assertJsonPath('data.categories', [])->assertJsonPath('data.edges', [])->assertJsonPath('data.tags', []);
        $this->assertTrue(Hash::check($credentials['password'], $user->password));
        $this->get('/')->assertSee('data-account', false);
        $this->post('/logout')->assertRedirect('/');
        $this->assertGuest();
        $this->post('/login', ['email' => $user->email, 'password' => 'wrong'])->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->post('/login', $credentials)->assertRedirect('/');
        $this->assertAuthenticatedAs($user);
    }

    public function test_invalid_registration_is_rejected(): void
    {
        $this->post('/register', ['email' => 'invalid', 'password' => 'abc'])->assertSessionHasErrors(['name', 'password', 'email']);
        $this->assertGuest();
    }
}
