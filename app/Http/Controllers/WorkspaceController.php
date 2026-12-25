<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveWorkspaceRequest;
use App\Services\WorkspaceStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkspaceController extends Controller
{
    public function show(Request $request, WorkspaceStore $store): JsonResponse
    {
        abort_unless($request->header('X-Account-Id') === (string) $request->user()->id, 403);

        return response()->json($store->load($request->user()))->header('Cache-Control', 'private, no-store');
    }

    public function versions(Request $request, WorkspaceStore $store, string $note, ?int $version = null): JsonResponse
    {
        abort_unless($request->header('X-Account-Id') === (string) $request->user()->id, 403);

        return response()->json($store->versions($request->user(), $note, $version))->header('Cache-Control', 'private, no-store');
    }

    public function document(Request $request, WorkspaceStore $store, string $document): JsonResponse
    {
        abort_unless($request->header('X-Account-Id') === (string) $request->user()->id, 403);

        return response()->json(['file' => $store->document($request->user(), $document, $request->routeIs('workspace.attachment'))])->header('Cache-Control', 'private, no-store');
    }

    public function update(SaveWorkspaceRequest $request, WorkspaceStore $store): JsonResponse
    {
        return response()->json(['revision' => $store->apply($request->user(), $request->validated())]);
    }
}
