<?php

use App\Http\Controllers\LearningAssistantController;
use App\Http\Controllers\SessionController;
use App\Http\Controllers\WorkspaceController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/', function (Request $request) {
    return response()->view($request->user() ? 'welcome' : 'auth')->header('Cache-Control', 'private, no-store');
})->name('home');

Route::middleware('guest')->group(function () {
    Route::get('/login', fn () => redirect()->route('home'))->name('login');
    Route::view('/register', 'auth', ['register' => true])->name('register');
    Route::post('/register', [SessionController::class, 'register'])->middleware('throttle:6,1');
    Route::post('/login', [SessionController::class, 'store'])->middleware('throttle:10,1');
});

Route::middleware('auth')->group(function () {
    Route::post('/logout', [SessionController::class, 'destroy'])->name('logout');
    Route::get('/api/workspace', [WorkspaceController::class, 'show'])->name('workspace.show');
    Route::get('/api/workspace/documents/{document}', [WorkspaceController::class, 'document'])
        ->where('document', '[a-zA-Z0-9_-]{1,80}')->name('workspace.document');
    Route::get('/api/workspace/attachments/{document}', [WorkspaceController::class, 'document'])
        ->where('document', '[a-zA-Z0-9_-]{1,80}')->name('workspace.attachment');
    Route::post('/api/workspace/assistant', LearningAssistantController::class)
        ->middleware('throttle:12,1')->name('workspace.assistant');
    Route::get('/api/workspace/notes/{note}/versions/{version?}', [WorkspaceController::class, 'versions'])
        ->where('note', '[a-zA-Z0-9_-]{1,80}')->whereNumber('version')->name('workspace.versions');
    Route::patch('/api/workspace', [WorkspaceController::class, 'update'])->name('workspace.update');
});
