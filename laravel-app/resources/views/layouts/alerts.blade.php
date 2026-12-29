@if(session('success'))
    <div class="alert alert-ok">{{ session('success') }}</div>
@endif
@if(session('error'))
    <div class="alert alert-err">{{ session('error') }}</div>
@endif
@if($errors->any())
    <div class="alert alert-err">
        @foreach($errors->all() as $err)
            <div>{{ $err }}</div>
        @endforeach
    </div>
@endif
