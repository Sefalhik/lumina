<?php

declare(strict_types=1);

namespace App\Services\Auth;

use DomainException;

/**
 * The administrator account was not created, for a reason the person at the keyboard can act on.
 * The message is shown as it is: it never carries what was typed.
 */
class AdminAccountRefused extends DomainException {}
