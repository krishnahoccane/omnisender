<?php

namespace App\Http\Controllers;

use App\Services\ActivityLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class AuthController extends Controller
{
    public function showLogin()
    {
        if (Auth::check()) {
            return redirect()->route('dashboard');
        }
        return view('auth.login');
    }

    public function login(Request $request)
    {
        $credentials = $request->validate([
            'email' => 'required|email',
            'password' => 'required|string',
        ]);

        if (Auth::attempt(['email' => strtolower($credentials['email']), 'password' => $credentials['password']], $request->boolean('remember'))) {
            $request->session()->regenerate();
            ActivityLogger::log('login', 'auth', auth()->user()->name.' signed in.', auth()->user(), $request);
            return redirect()->intended(route('dashboard'));
        }

        ActivityLogger::log('login_failed', 'auth', 'Failed login attempt for "'.strtolower($credentials['email']).'".', null, $request);
        return back()->withInput($request->only('email'))->with('error', 'Invalid email or password.');
    }

    public function logout(Request $request)
    {
        ActivityLogger::log('logout', 'auth', auth()->user()->name.' signed out.', auth()->user(), $request);
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        return redirect()->route('login');
    }
}
