<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>NodeMD — Connect Your Notes. Expand Your Knowledge.</title>
<link rel="icon" href="/logo-nodemd.png">
@vite(['resources/css/app.css','resources/js/app.js'])
</head>
<body><div id="app" data-account="{{ auth()->id() }}" data-name="{{ auth()->user()->name }}" data-email="{{ auth()->user()->email }}" data-token="{{ csrf_token() }}"
    data-model="{{ config('services.assistant.endpoint') ? config('services.assistant.model') : '' }}"
    data-provider="{{ parse_url((string) config('services.assistant.endpoint'), PHP_URL_HOST) }}"><p class="empty" role="status">Opening workspace…</p></div><form method="post" action="/logout" id="logout" hidden>@csrf</form></body>
</html>

