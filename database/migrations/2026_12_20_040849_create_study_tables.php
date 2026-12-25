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
        Schema::create('flashcards', function (Blueprint $table) {
            $table->unsignedBigInteger('workspace_id');
            $table->string('id', 80);
            $table->unsignedInteger('sort_index');
            $table->string('note_id', 80);
            $table->text('front');
            $table->longText('back');
            $table->unsignedBigInteger('due');
            $table->unsignedInteger('interval_days');
            $table->unsignedInteger('reviews');
            $table->unsignedBigInteger('last_review');
            $table->string('rating', 10);
            $table->primary(['workspace_id', 'id']);
            $table->foreign(['workspace_id', 'note_id'])->references(['workspace_id', 'id'])->on('notes')->cascadeOnDelete();
        });

        Schema::create('study_sessions', function (Blueprint $table) {
            $table->unsignedBigInteger('workspace_id');
            $table->string('id', 80);
            $table->unsignedInteger('sort_index');
            $table->string('space', 80);
            $table->string('kind', 10);
            $table->unsignedBigInteger('started');
            $table->unsignedBigInteger('ended');
            $table->unsignedInteger('seconds');
            foreach (['again', 'hard', 'good', 'easy'] as $rating) {
                $table->unsignedInteger($rating);
            }
            $table->primary(['workspace_id', 'id']);
            $table->foreign(['workspace_id', 'space'])->references(['workspace_id', 'id'])->on('spaces')->cascadeOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('study_sessions');
        Schema::dropIfExists('flashcards');
    }
};
