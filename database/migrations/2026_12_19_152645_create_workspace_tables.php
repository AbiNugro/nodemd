<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('workspaces', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('revision')->default(0);
            $table->json('preferences')->nullable();
            $table->timestamps();
        });
        foreach (['spaces', 'categories', 'tags', 'notes', 'relationships'] as $name) {
            Schema::create($name, function (Blueprint $table) use ($name) {
                $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
                $table->string('id', 80);
                $table->primary(['workspace_id', 'id']);
                $table->unsignedInteger('sort_index');
                $table->text('description')->nullable();
                if ($name === 'relationships') {
                    $table->string('from', 80);
                    $table->string('to', 80);
                    $table->string('type', 40);

                    return;
                }
                $table->string('name');
                $table->string('icon', 80);
                $table->string('color', 7);
                if (in_array($name, ['categories', 'notes'], true)) {
                    $table->string('space', 80);
                    $table->string('parent', 80)->default('');
                    $table->unsignedBigInteger('deleted')->default(0);
                    $table->index(['workspace_id', 'space', 'parent']);
                }
                if ($name === 'notes') {
                    $table->longText('body');
                    $table->string('status', 32);
                    $table->boolean('favorite');
                    foreach (['created', 'updated', 'opened', 'position'] as $key) {
                        $table->unsignedBigInteger($key)->default(0);
                    }
                }
            });
        }
        Schema::create('note_tag', function (Blueprint $table) {
            $table->unsignedBigInteger('workspace_id');
            $table->string('note_id', 80);
            $table->string('tag_id', 80);
            $table->unsignedInteger('sort_index');
            $table->primary(['workspace_id', 'note_id', 'tag_id']);
            $table->foreign(['workspace_id', 'note_id'])->references(['workspace_id', 'id'])->on('notes')->cascadeOnDelete();
            $table->foreign(['workspace_id', 'tag_id'])->references(['workspace_id', 'id'])->on('tags')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        foreach (['note_tag', 'relationships', 'notes', 'tags', 'categories', 'spaces', 'workspaces'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
