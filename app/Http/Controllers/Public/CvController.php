<?php

declare(strict_types=1);

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Models\Experience;
use App\Services\CvLineMap;
use App\Services\CvService;
use Illuminate\View\View;

class CvController extends Controller
{
    public function index(CvService $cv, CvLineMap $map): View
    {
        $experiences = Experience::mostRecentFirst()->get();

        return view('cv', [
            'timeline' => $cv->timeline($experiences, today()),
            'map' => $map->draw($experiences),
        ]);
    }
}
