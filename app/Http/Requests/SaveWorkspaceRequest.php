<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SaveWorkspaceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (string) $this->user()->getKey() === $this->header('X-Account-Id');
    }

    public function rules(): array
    {
        $id = ['required', 'string', 'regex:/^[a-zA-Z0-9_-]{1,80}$/D'];
        $sets = 'array:spaces,categories,tags,notes,edges';
        $rules = [
            'revision' => ['required', 'integer', 'min:0'],
            'activity' => ['sometimes', 'array', 'list'],
            'activity.*' => ['array:id,position,opened'],
            'activity.*.id' => $id,
            'activity.*.opened' => ['required', 'integer', 'between:0,9007199254740991'],
            'activity.*.position' => ['required', 'integer', 'between:0,9007199254740991'],
            'changes' => ['sometimes', $sets],
            'changes.*' => ['array', 'list'],
            'remove' => ['sometimes', $sets],
            'remove.*' => ['array', 'list'],
            'remove.*.*' => $id,
            'changes.edges.*' => ['array:id,from,to,type,description'],
            'changes.edges.*.id' => $id,
            'changes.edges.*.from' => $id,
            'changes.edges.*.to' => $id,
            'changes.edges.*.type' => ['required', Rule::in(['Related to', 'Part of', 'Prerequisite', 'Used in', 'Example of', 'Similar to', 'Depends on'])],
            'changes.edges.*.description' => ['nullable', 'string', 'max:10000'],
            'changes.notes.*.body' => ['present', 'string', 'max:4000000'],
            'changes.notes.*.extension' => ['sometimes', 'required', 'string', 'regex:/^(md|markdown)$/iD'],
            'changes.notes.*.tags' => ['present', 'array', 'list'],
            'changes.notes.*.tags.*' => ['string', 'max:255'],
            'changes.notes.*.status' => ['required', Rule::in(['Not Started', 'Learning', 'Studied', 'Understood', 'Needs Review'])],
            'changes.notes.*.favorite' => ['required', 'boolean'],
        ];
        $time = ['integer', 'min:0', 'max:9007199254740991'];
        foreach (['spaces', 'categories', 'tags', 'notes'] as $key) {
            $base = "changes.$key.*";
            $fields = 'array:id,name,color,icon,description,space,parent';
            $rules["$base.id"] = $id;
            $rules["$base.name"] = ['required', 'string', 'max:255'];
            $rules["$base.color"] = ['required', 'regex:/^#[A-Fa-f0-9]{6}$/D'];
            $rules["$base.icon"] = ['required', 'string', 'max:80'];
            $rules["$base.description"] = ['nullable', 'string', 'max:10000'];
            if (in_array($key, ['notes', 'categories'], true)) {
                $fields .= ',deleted';
                $rules["$base.space"] = $id;
                $rules["$base.parent"] = ['present', 'string', 'max:80'];
                $rules["$base.deleted"] = ['sometimes', ...$time];
            }
            if ($key === 'notes') {
                $fields .= ',body,extension,tags,status,favorite,created,updated,opened,position';
                foreach (['created', 'updated', 'opened', 'position'] as $field) {
                    $rules["$base.$field"] = ['sometimes', ...$time];
                }
            }
            $rules[$base] = [$fields];
        }
        $prefs = [
            'name' => ['required', 'string', 'max:50'],
            'theme' => [Rule::in(['Light', 'Dark', 'System'])],
            'accent' => ['regex:/^#[A-Fa-f0-9]{6}$/D'],
            'last' => ['string', 'max:512', 'regex:~^/(?!/)~'],
        ];
        foreach (['space', 'defaultSpace', 'startup', 'density', 'font', 'readingFont', 'mode', 'layout', 'color', 'view'] as $key) {
            $prefs[$key] = ['string', 'max:100'];
        }
        foreach (['restore', 'hidden', 'reduce', 'autosave', 'numbers', 'wrap', 'spell', 'sync', 'progress', 'toc', 'labels', 'groups', 'lines', 'hideToolbar', 'hideGuide', 'visitedGraph'] as $key) {
            $prefs[$key] = ['boolean'];
        }
        foreach (['width', 'size', 'tab', 'editorSize', 'reading', 'content', 'spacing', 'nodeSize'] as $key) {
            $prefs[$key] = ['numeric', 'between:1,1500'];
        }
        foreach (['tabs', 'pins', 'expanded', 'recent'] as $key) {
            $prefs[$key] = ['array', 'list'];
            $rules["preferences.$key.*"] = ['string', 'max:512'];
        }
        $rules['preferences'] = ['sometimes', 'array:'.implode(',', array_keys($prefs))];
        foreach ($prefs as $key => $constraints) {
            $rules["preferences.$key"] = ['sometimes', ...$constraints];
        }

        return $rules;
    }
}
