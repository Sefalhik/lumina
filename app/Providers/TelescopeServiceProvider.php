<?php

namespace App\Providers;

use Laravel\Telescope\TelescopeApplicationServiceProvider;

/**
 * Telescope, on a developer's machine only: AppServiceProvider registers this provider in the
 * `local` environment and nowhere else — TelescopeRegistrationTest holds it. It overrides nothing.
 *
 * The stub Telescope publishes filtered entries, hid request details and defined who may open the
 * console outside `local`. None of it ever ran here, since there is no outside: in `local` the filter
 * kept every entry, the details were never hidden, and Telescope authorizes without asking the gate.
 * Mutating it changed no test (LUMN-160), and a guard that cannot fire is deleted. Should Telescope
 * ever be registered elsewhere, the parent's gate refuses everyone until one is written.
 */
class TelescopeServiceProvider extends TelescopeApplicationServiceProvider {}
