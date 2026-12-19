<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <title>{{ ($register ?? false) ? 'Create account' : 'Sign in' }} · NodeMD</title>
    <link rel="icon" href="/logo-nodemd.png">
    @vite('resources/css/app.css')
</head>
<body class="authPage">
    <main class="authShell">
        <div class="authBrand">
            <img src="/logo-nodemd.png" alt="" width="44" height="44"> NodeMD
        </div>
        <form class="authForm" action="{{ ($register ?? false) ? '/register' : '/login' }}" method="post">
            @csrf
            <div>
                <h1>{{ ($register ?? false) ? 'Create your account' : 'Welcome back' }}</h1>
                <p>{{ ($register ?? false) ? 'Start your personal learning workspace.' : 'Sign in to your learning workspace.' }}</p>
            </div>
            @if ($errors->any())
                <div role="alert" class="error">{{ $errors->first() }}</div>
            @endif
            @if ($register ?? false)
                <label>Display name
                    <input name="name" required maxlength="50" autocomplete="name" value="{{ old('name') }}" autofocus>
                </label>
            @endif
            <label>Email
                <input type="email" name="email" autocomplete="email" value="{{ old('email') }}" required maxlength="255" placeholder="you@example.com" @if (!($register ?? false)) autofocus @endif>
            </label>
            <label>Password
                <input type="password" name="password" required autocomplete="{{ ($register ?? false) ? 'new-password' : 'current-password' }}" @if ($register ?? false) minlength="10" maxlength="72" placeholder="At least 10 characters" @endif>
            </label>
            @if ($register ?? false)
                <label>Confirm password
                    <input type="password" name="password_confirmation" required autocomplete="new-password" minlength="10" maxlength="72">
                </label>
            @else
                <label class="remember"><input type="checkbox" name="remember" value="1"> Keep me signed in</label>
            @endif
            <button type="submit" class="primary">{{ ($register ?? false) ? 'Create account' : 'Sign in' }}</button>
            <p class="text-center">
                @if ($register ?? false)
                    Already have an account? <a href="/">Sign in</a>
                @else
                    New to NodeMD? <a href="/register">Create account</a>
                @endif
            </p>
        </form>
    </main>
</body>
</html>
