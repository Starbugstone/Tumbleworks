<?php
/**
 * Routes the unchanged controller in scripts/o2switch to preprod's own branch (develop), host and directories.
 * install.sh runs it: php configure.php /home/USER. It never reads or writes production's files.
 */
declare(strict_types=1);
require_once __DIR__.'/../o2switch/deploy.php';

/** A checkout of its own as well: every fetch moves that checkout's FETCH_HEAD. */
function preprodTarget(string $home, string $php): array
{
    $root = "$home/apps/tumbleworks-preprod";
    return [
        'root' => $root,
        'repository_path' => "$home/repositories/tumbleworks-preprod",
        'github_repository' => 'Starbugstone/Tumbleworks',
        'branch' => 'develop',
        'workflow' => 'ci.yml',
        'token_file' => "$root/shared/github-token",
        'php_bin' => $php,
        'composer_bin' => '/usr/local/bin/composer', // Unused by vite-static.
        'node_bin_dir' => '/opt/alt/alt-nodejs24/root/usr/bin',
        'url' => 'https://preprod.tumbleworks.starbugstone.com',
        'keep_releases' => 3,
        'profile' => 'vite-static',
        'frontend_dir' => '.',
        'frontend_output' => 'dist',
        'health_mode' => 'static',
    ];
}

/** Writes a fresh installation's settings, or checks that existing ones still point at preprod. */
function configurePreprod(string $home, string $php): string
{
    $target = preprodTarget($home, $php);
    $path = $target['root'].'/control/config.json';
    if (is_link($path) || !is_file($path)) throw new RuntimeException('Expected the config.json that install.sh creates.');
    $current = HostingDeployer::readJson($path);
    if (!str_starts_with($current['root'] ?? '', '/home/CPANEL_USER/')) {
        foreach (['root', 'repository_path', 'github_repository', 'branch', 'workflow', 'token_file', 'url', 'profile', 'health_mode'] as $key) {
            if (($current[$key] ?? null) !== $target[$key]) throw new RuntimeException("Existing $key does not match preprod; nothing was changed.");
        }
        return 'Kept the existing preprod configuration.';
    }
    new HostingDeployer($target); // Refuses invalid settings before they are saved.
    $json = json_encode($target, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)."\n";
    if (file_put_contents("$path.next", $json) !== strlen($json) || !chmod("$path.next", 0600) || !rename("$path.next", $path)) {
        throw new RuntimeException('Cannot save the configuration.');
    }
    return 'Saved the preprod configuration.';
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    umask(0077);
    try {
        if (PHP_SAPI !== 'cli' || count($argv) !== 2) throw new RuntimeException('Usage: php configure.php /home/USER');
        echo configurePreprod($argv[1], PHP_BINARY)."\n";
    } catch (Throwable $error) {
        fwrite(STDERR, $error->getMessage()."\n");
        exit(1);
    }
}
