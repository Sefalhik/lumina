<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('experiences', function (Blueprint $table) {
            // What a position is recognised by from one environment to the next, and later the link to
            // it (LUMN-141): it outlives a corrected title. Required from the start, with no default
            // and nothing to fill in: no environment holds a position yet (2026-12-20). On one that
            // does, PostgreSQL refuses the migration, before the release is put in service.
            $table->string('slug')->unique();
        });
    }

    public function down(): void
    {
        Schema::table('experiences', function (Blueprint $table) {
            $table->dropColumn('slug');
        });
    }
};
