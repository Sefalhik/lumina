<?php

declare(strict_types=1);

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Models\SiteIdentity;
use App\Services\LegalNoticeService;
use Illuminate\View\View;

class LegalController extends Controller
{
    public function index(LegalNoticeService $legal): View
    {
        return view('legal', ['notice' => $legal->notice(SiteIdentity::first())]);
    }
}
