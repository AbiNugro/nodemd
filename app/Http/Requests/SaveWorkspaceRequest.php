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
        $sets = 'array:spaces,categories,tags,notes,edges,cards,sessions,documents,attachments';
        $timestamp = ['required', 'integer:strict', 'between:0,8640000000000000'];
        $count = ['required', 'integer:strict', 'between:0,2147483647'];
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
            'changes.attachments.*' => ['array:id,space,parent,name,file'],
            'changes.attachments.*.id' => $id,
            'changes.attachments.*.space' => $id,
            'changes.attachments.*.parent' => ['present', 'string', 'max:80'],
            'changes.attachments.*.name' => ['required', 'string', 'max:255', 'regex:~^[^/\\\\\x00-\x1f]+\.(png|jpe?g|webp|gif|avif|bmp|pdf|txt|csv|json|docx?|xlsx?|pptx?|odt|ods|mp3|wav|mp4|webm)$~iD'],
            'changes.attachments.*.file' => ['sometimes', 'required', 'string', 'max:13981016'],
            'changes.documents.*' => ['array:id,note_id,filename,file,annotations'],
            'changes.documents.*.id' => $id,
            'changes.documents.*.note_id' => $id,
            'changes.documents.*.filename' => ['required', 'string', 'max:255', 'ends_with:.pdf,.PDF'],
            'changes.documents.*.file' => ['sometimes', 'required', 'string', 'max:13981016'],
            'changes.documents.*.annotations' => ['present', 'array', 'list', 'max:1000'],
            'changes.documents.*.annotations.*' => ['array:id,page,quote,comment,color,rects'],
            'changes.documents.*.annotations.*.id' => [...$id, 'distinct:strict'],
            'changes.documents.*.annotations.*.page' => ['required', 'integer:strict', 'between:1,1000000'],
            'changes.documents.*.annotations.*.quote' => ['present', 'string', 'max:8000'],
            'changes.documents.*.annotations.*.comment' => ['present', 'string', 'max:4000'],
            'changes.documents.*.annotations.*.color' => ['required', Rule::in(['yellow', 'green', 'blue', 'pink'])],
            'changes.documents.*.annotations.*.rects' => ['present', 'array', 'list', 'max:150'],
            'changes.documents.*.annotations.*.rects.*' => ['array', 'list', 'size:4'],
            'changes.documents.*.annotations.*.rects.*.*' => ['numeric:strict', 'between:0,1'],
            'changes.cards.*' => ['array:id,note_id,front,back,due,interval_days,reviews,last_review,rating'],
            'changes.cards.*.id' => $id,
            'changes.cards.*.note_id' => $id,
            'changes.cards.*.front' => ['required', 'string', 'max:2000'],
            'changes.cards.*.back' => ['required', 'string', 'max:32000'],
            'changes.cards.*.due' => $timestamp,
            'changes.cards.*.interval_days' => ['required', 'integer:strict', 'between:0,365'],
            'changes.cards.*.reviews' => $count,
            'changes.cards.*.last_review' => $timestamp,
            'changes.cards.*.rating' => ['required', Rule::in(['New', 'Again', 'Hard', 'Good', 'Easy'])],
            'changes.sessions.*' => ['array:id,space,kind,started,ended,seconds,again,hard,good,easy'],
            'changes.sessions.*.id' => $id,
            'changes.sessions.*.space' => $id,
            'changes.sessions.*.kind' => ['required', Rule::in(['Focus', 'Review'])],
            'changes.sessions.*.started' => $timestamp,
            'changes.sessions.*.ended' => [...$timestamp, 'gte:changes.sessions.*.started'],
            'changes.sessions.*.seconds' => $count,
            'changes.sessions.*.again' => $count,
            'changes.sessions.*.hard' => $count,
            'changes.sessions.*.good' => $count,
            'changes.sessions.*.easy' => $count,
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
            'fileSort' => [Rule::in(['Original', 'Name A–Z', 'Name Z–A', 'Manual'])],
            'fileOrder' => ['array', 'list'],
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
        $rules['preferences.fileOrder.*'] = $id;
        foreach ($prefs as $key => $constraints) {
            $rules["preferences.$key"] = ['sometimes', ...$constraints];
        }

        return $rules;
    }
}
