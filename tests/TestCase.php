<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Lottery;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();

        // Laravel's error handler drops every deprecation while the application runs in tests, so
        // PHPUnit reported none however many there were. This turns each one into an exception.
        // A deprecation a test cannot avoid — raised by a package, not by this code — is let
        // through with withDeprecationHandling() in that test, and the reason in a comment.
        $this->withoutDeprecationHandling();

        // No test reaches the network (docs/testing/README.md): a request no fake answers
        // throws instead of leaving the machine. A test fakes what it calls; one that calls
        // nothing needs nothing.
        Http::preventStrayRequests();

        // One visit in fifty deletes the logs past their duration (PruneExpiredData), and the suite makes
        // hundreds: none is drawn, or a test would delete those of the machine it runs on. A test of a
        // draw asks for it with Lottery::alwaysWin().
        Lottery::alwaysLose();
    }
}
