<?php

declare(strict_types=1);

namespace Tests\Unit\Services\Smoke\Site;

use App\Services\Smoke\Site\StreamCertificateInspector;
use OpenSSLAsymmetricKey;
use OpenSSLCertificate;
use OpenSSLCertificateSigningRequest;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\ExpectationFailedException;
use PHPUnit\Framework\TestCase;

/**
 * The parsing is tested on a certificate generated in memory; the connection, against TLS servers
 * the test starts on 127.0.0.1, in a process of their own. Nothing leaves the machine: the project
 * rule is no real network call in a test.
 *
 * Verification stays on, as in production. The servers present certificates signed by an authority
 * the test makes, trusted for the length of a test through SSL_CERT_FILE — read by OpenSSL whenever
 * PHP is given no CA of its own — so the code under test is the code that runs.
 */
class StreamCertificateInspectorTest extends TestCase
{
    /**
     * The digest is the test's, not the machine's. Without one, PHP reads `default_md` from the
     * `[req]` section of the system's openssl.cnf; Fedora's has none, so PHP signs with SHA-1, which
     * Fedora's crypto policy refuses — `invalid digest`, and the request came back as `true` (LUMN-155).
     */
    private const array OPENSSL_OPTIONS = ['digest_alg' => 'sha256'];

    private const array KEY = ['private_key_bits' => 2048];

    /**
     * The test's own OpenSSL configuration, so that no section is read from the machine's: an
     * authority, and a server certificate for localhost signed by it.
     */
    private const string CONFIGURATION = <<<'CNF'
        [req]
        distinguished_name = subject
        [subject]
        [authority]
        basicConstraints = critical, CA:true
        keyUsage = critical, keyCertSign, cRLSign
        subjectKeyIdentifier = hash
        [server]
        basicConstraints = CA:false
        subjectAltName = DNS:localhost
        authorityKeyIdentifier = keyid
        CNF;

    /**
     * A TLS server: prints its port, then hands its certificate to every connection, until killed.
     * `by-name` serves it only to a client that names the host — SNI.
     */
    private const string SERVER = <<<'PHP'
        [, $file, $mode] = $argv;
        $ssl = $mode === 'by-name' ? ['SNI_server_certs' => ['localhost' => $file]] : ['local_cert' => $file];
        $server = stream_socket_server('tls://127.0.0.1:0', $code, $message, STREAM_SERVER_BIND | STREAM_SERVER_LISTEN, stream_context_create(['ssl' => $ssl]));
        if ($server === false) {
            exit(1);
        }
        echo substr((string) strrchr((string) stream_socket_get_name($server, false), ':'), 1), "\n";
        while (true) {
            $client = @stream_socket_accept($server, -1);
            if ($client !== false) {
                fclose($client);
            }
        }
        PHP;

    private string $directory;

    private string $configuration;

    /** @var list<resource> */
    private array $servers = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->directory = sys_get_temp_dir().'/certificate-inspector-'.bin2hex(random_bytes(6));
        mkdir($this->directory);
        $this->configuration = $this->directory.'/openssl.cnf';
        file_put_contents($this->configuration, self::CONFIGURATION);
    }

    protected function tearDown(): void
    {
        foreach ($this->servers as $server) {
            proc_terminate($server, 9);
            proc_close($server);
        }
        putenv('SSL_CERT_FILE');
        array_map(unlink(...), glob($this->directory.'/*') ?: []);
        rmdir($this->directory);
        parent::tearDown();
    }

    public function test_it_reads_the_expiry_of_a_certificate(): void
    {
        [$certificate] = $this->issue(30);
        // What the options asked for, seen on every machine: one that would still sign with SHA-1,
        // as Ubuntu does, would otherwise hide that the options were lost.
        $this->assertSame('RSA-SHA256', openssl_x509_parse($certificate)['signatureTypeSN'] ?? null);

        $this->assertSame(30, $this->daysUntil(StreamCertificateInspector::expiryOf($certificate)));
    }

    public function test_something_that_is_not_a_certificate_has_no_expiry(): void
    {
        $this->assertNull(@StreamCertificateInspector::expiryOf('not a certificate'));
    }

    public function test_an_unreachable_host_yields_no_certificate(): void
    {
        $server = stream_socket_server('tcp://127.0.0.1:0');
        $this->assertNotFalse($server);
        $port = $this->portOf($server);
        fclose($server);

        $this->assertNull(new StreamCertificateInspector(1.0)->expiresAt('127.0.0.1', $port));
    }

    public function test_it_reads_the_expiry_of_the_certificate_a_server_presents(): void
    {
        $port = $this->serve($this->trustedAuthority(), 30);

        $this->assertSame(30, $this->daysUntil(new StreamCertificateInspector(5.0)->expiresAt('localhost', $port)));
    }

    public function test_it_names_the_host_to_a_server_that_presents_a_certificate_only_by_name(): void
    {
        $port = $this->serve($this->trustedAuthority(), 30, byNameOnly: true);

        $this->assertSame(30, $this->daysUntil(new StreamCertificateInspector(5.0)->expiresAt('localhost', $port)));
    }

    /** A browser would refuse each of these, and so does the probe: the smoke check reports it. */
    public function test_a_certificate_signed_by_an_unknown_authority_is_not_read(): void
    {
        $port = $this->serve($this->issue(30, extensions: 'authority', commonName: 'Unknown CA'), 30);

        $this->assertNull(new StreamCertificateInspector(5.0)->expiresAt('localhost', $port));
    }

    public function test_a_certificate_for_another_host_is_not_read(): void
    {
        $port = $this->serve($this->trustedAuthority(), 30);

        // The certificate names localhost; the address it is reached by is not that name.
        $this->assertNull(new StreamCertificateInspector(5.0)->expiresAt('127.0.0.1', $port));
    }

    public function test_an_expired_certificate_is_not_read(): void
    {
        // Valid for no day at all: it expires the second it is signed.
        $port = $this->serve($this->trustedAuthority(), 0);
        sleep(2);

        $this->assertNull(new StreamCertificateInspector(5.0)->expiresAt('localhost', $port));
    }

    public function test_it_gives_up_on_a_server_that_never_answers_within_its_timeout(): void
    {
        // Accepts the connection, through the kernel's backlog, and never says a word of TLS.
        $server = stream_socket_server('tcp://127.0.0.1:0');
        $this->assertNotFalse($server);
        $started = microtime(true);

        $this->assertNull(new StreamCertificateInspector(1.0)->expiresAt('127.0.0.1', $this->portOf($server)));
        $this->assertLessThan(3.0, microtime(true) - $started);
        fclose($server);
    }

    /**
     * One refusal per step, each made on any machine. A key under OpenSSL's minimum size. A 512-bit
     * RSA key that cannot carry a SHA-512 signature: the request is made and not signed, and comes
     * back as `true`, the shape of Fedora's refusal of SHA-1. A certificate asked for extensions its
     * configuration lacks: PHP refuses it before OpenSSL is asked, and says why in its warning. What
     * OpenSSL's queue then holds is the machine's — nothing under Fedora, the lookup of a missing
     * ~/.rnd under Ubuntu — so no reason of OpenSSL's is expected there.
     *
     * @return array<string, array{0: array<string, int|string>, 1: array<string, string>, 2: class-string, 3: string|null, 4: list<string>, 5?: string}>
     */
    public static function refusals(): array
    {
        return [
            'the key' => [['private_key_bits' => 384], self::OPENSSL_OPTIONS, OpenSSLAsymmetricKey::class, 'key size too small', []],
            'the certificate' => [
                self::KEY,
                self::OPENSSL_OPTIONS,
                OpenSSLCertificate::class,
                null,
                ['openssl_csr_sign(): Error loading extensions_section section missing'],
                'missing',
            ],
            'the request' => [
                ['private_key_bits' => 512],
                ['digest_alg' => 'sha512'],
                OpenSSLCertificateSigningRequest::class,
                'digest too big for rsa key',
                ['openssl_csr_new(): Error signing request'],
            ],
        ];
    }

    /**
     * The acceptance criterion 2 of LUMN-155: a step OpenSSL refuses fails the test on its own line,
     * with OpenSSL's reason, and not one line further as a TypeError.
     *
     * @param  array<string, int|string>  $key
     * @param  array<string, string>  $options
     * @param  class-string  $expected
     * @param  list<string>  $expectedWarnings  the start of each warning PHP raises
     */
    #[DataProvider('refusals')]
    public function test_a_step_openssl_refuses_fails_on_its_own_line_and_says_why(
        array $key,
        array $options,
        string $expected,
        ?string $reason,
        array $expectedWarnings,
        ?string $extensions = null,
    ): void {
        // An error an earlier call leaves in the queue: not this step's, not to be reported as it.
        openssl_pkey_get_private('not a key');
        // The warning PHP raises with a refusal is part of what is expected, and asserted.
        $warnings = [];
        set_error_handler(static function (int $level, string $message) use (&$warnings): bool {
            $warnings[] = $message;

            return true;
        }, E_WARNING);

        try {
            $this->issue(30, extensions: $extensions, key: $key, options: $options);
        } catch (ExpectationFailedException $failure) {
            // The full stop matters: OpenSSLCertificate is the start of OpenSSLCertificateSigningRequest.
            $this->assertStringContainsString("instance of class {$expected}.", $failure->getMessage());
            if ($reason !== null) {
                $this->assertStringContainsString($reason, $failure->getMessage());
            }
            $this->assertStringNotContainsString('DECODER routines', $failure->getMessage());
            $this->assertCount(count($expectedWarnings), $warnings);
            foreach ($expectedWarnings as $index => $expectedWarning) {
                $this->assertStringStartsWith($expectedWarning, $warnings[$index]);
            }

            return;
        } finally {
            restore_error_handler();
        }

        $this->fail('A step OpenSSL refuses did not fail where it was made.');
    }

    /**
     * Each step is checked for what it must return, not only for `false`: `openssl_csr_new` returns
     * `true` when the request was made but could not be signed, and the failure then surfaced one
     * line further, as a TypeError that said nothing of OpenSSL.
     *
     * @param  array{0: OpenSSLCertificate, 1: OpenSSLAsymmetricKey}|null  $issuer  self-signed without one
     * @param  array<string, int|string>  $key
     * @param  array<string, string>  $options
     * @return array{0: OpenSSLCertificate, 1: OpenSSLAsymmetricKey}
     */
    private function issue(
        int $days,
        ?array $issuer = null,
        ?string $extensions = null,
        string $commonName = 'localhost',
        array $key = self::KEY,
        array $options = self::OPENSSL_OPTIONS,
    ): array {
        $options += ['config' => $this->configuration];
        // Extensions belong to the certificate, not the request: PHP would check them at both steps.
        $signing = $options + ($extensions === null ? [] : ['x509_extensions' => $extensions]);
        // Errors left in OpenSSL's queue by earlier calls would otherwise be reported as this one's.
        $this->openSslErrors();

        $privateKey = openssl_pkey_new($key);
        $this->assertInstanceOf(OpenSSLAsymmetricKey::class, $privateKey, $this->openSslErrors());
        $csr = openssl_csr_new(['commonName' => $commonName], $privateKey, $options);
        $this->assertInstanceOf(OpenSSLCertificateSigningRequest::class, $csr, $this->openSslErrors());
        $certificate = openssl_csr_sign($csr, $issuer[0] ?? null, $issuer[1] ?? $privateKey, $days, $signing);
        $this->assertInstanceOf(OpenSSLCertificate::class, $certificate, $this->openSslErrors());

        return [$certificate, $privateKey];
    }

    /**
     * An authority the machine trusts for the length of this test.
     *
     * @return array{0: OpenSSLCertificate, 1: OpenSSLAsymmetricKey}
     */
    private function trustedAuthority(): array
    {
        $authority = $this->issue(30, extensions: 'authority', commonName: 'Lumina test CA');
        $file = $this->directory.'/authority.pem';
        $this->assertTrue(openssl_x509_export_to_file($authority[0], $file));
        putenv("SSL_CERT_FILE={$file}");

        return $authority;
    }

    /**
     * Starts a TLS server on 127.0.0.1 presenting a localhost certificate the authority signs.
     *
     * @param  array{0: OpenSSLCertificate, 1: OpenSSLAsymmetricKey}  $authority
     */
    private function serve(array $authority, int $days, bool $byNameOnly = false): int
    {
        [$certificate, $key] = $this->issue($days, $authority, 'server');
        $this->assertTrue(openssl_x509_export($certificate, $certificatePem));
        $this->assertTrue(openssl_pkey_export($key, $keyPem));
        $file = $this->directory.'/server-'.count($this->servers).'.pem';
        file_put_contents($file, $certificatePem.$keyPem);

        $process = proc_open(
            [PHP_BINARY, '-r', self::SERVER, $file, $byNameOnly ? 'by-name' : 'any'],
            [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']],
            $pipes,
        );
        $this->assertIsResource($process);
        $this->servers[] = $process;
        stream_set_timeout($pipes[1], 5);
        $port = (int) fgets($pipes[1]);
        fclose($pipes[1]);
        $this->assertGreaterThan(0, $port, 'The TLS server of the test did not start.');

        return $port;
    }

    /** @param resource $server */
    private function portOf($server): int
    {
        return (int) substr((string) strrchr((string) stream_socket_get_name($server, false), ':'), 1);
    }

    private function daysUntil(?\DateTimeImmutable $expiry): ?int
    {
        return $expiry === null ? null : (int) round(($expiry->getTimestamp() - time()) / 86400);
    }

    /** Empties OpenSSL's error queue, and says what it held. */
    private function openSslErrors(): string
    {
        $errors = [];
        while (($error = openssl_error_string()) !== false) {
            $errors[] = $error;
        }

        return 'OpenSSL: '.implode(' | ', $errors);
    }
}
