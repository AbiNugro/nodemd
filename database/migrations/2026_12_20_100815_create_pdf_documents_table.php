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
        Schema::create('pdf_documents', function (Blueprint $table) {
            $table->unsignedBigInteger('workspace_id');
            $table->string('id', 80);
            $table->unsignedInteger('sort_index');
            $table->string('note_id', 80);
            $table->string('filename');
            $table->json('annotations');
            $table->longText('file');
            $table->primary(['workspace_id', 'id']);
            $table->foreign(['workspace_id', 'note_id'])->references(['workspace_id', 'id'])->on('notes')->cascadeOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('pdf_documents');
    }
};
