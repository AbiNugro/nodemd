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
        Schema::create('attachments', function (Blueprint $table) {
            $table->unsignedBigInteger('workspace_id');
            $table->string('id', 80);
            $table->unsignedInteger('sort_index');
            $table->string('space', 80);
            $table->string('parent', 80);
            $table->string('name');
            $table->longText('file');
            $table->primary(['workspace_id', 'id']);
            $table->foreign(['workspace_id', 'space'])->references(['workspace_id', 'id'])->on('spaces')->cascadeOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('attachments');
    }
};
