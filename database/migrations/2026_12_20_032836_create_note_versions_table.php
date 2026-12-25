<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('note_versions', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('workspace_id');
            $table->string('note_id', 80);
            $table->string('name');
            $table->longText('body');
            $table->unsignedBigInteger('archived_at');
            $table->index(['workspace_id', 'note_id', 'id']);
            $table->foreign(['workspace_id', 'note_id'])->references(['workspace_id', 'id'])->on('notes')->cascadeOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('note_versions');
    }
};
