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
        Schema::create('note_visits', function (Blueprint $table) {
            $table->unsignedBigInteger('workspace_id');
            $table->string('note_id', 80);
            $table->unsignedBigInteger('opened');
            $table->primary(['workspace_id', 'note_id', 'opened']);
            $table->index(['workspace_id', 'opened']);
            $table->foreign(['workspace_id', 'note_id'])->references(['workspace_id', 'id'])->on('notes')->cascadeOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('note_visits');
    }
};
