<?php
/** Preprod's route through the real controller, beside a production installation that must not change. No network or host. */
declare(strict_types=1);
require __DIR__.'/../../scripts/preprod/configure.php';

function check(bool $condition, string $message): void
{
    if (!$condition) throw new RuntimeException($message);
}

class RoutedDeployer extends HostingDeployer
{
    public string $sha;
    public array $run = [];
    public bool $health = true;
    protected function preflight(): void {}
    protected function head(): string { return $this->sha; }
    protected function github(string $path, ?array $data = null): array
    {
        [$workflow, $query] = explode('?', $path, 2);
        parse_str($query, $asked);
        check($workflow === '/actions/workflows/ci.yml/runs', 'Wrong workflow asked');
        check($asked === ['branch' => 'develop', 'event' => 'push', 'head_sha' => $this->sha, 'per_page' => '1'], 'The gate must ask for the develop push run of this exact commit');
        return ['workflow_runs' => [$this->run]];
    }
    protected function build(string $sha, string $id): void
    {
        mkdir($this->config['root']."/releases/$id/public", 0700, true);
        file_put_contents($this->config['root']."/releases/$id/public/release.txt", "$id\n");
    }
    protected function healthy(string $id, ?string $previous = null): bool { return $this->health; }
}

/** Every path, its type, contents and permissions. */
function snapshot(string $directory): array
{
    $seen = [];
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($directory, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::SELF_FIRST) as $file) {
        $path = $file->getPathname();
        $seen[$path] = is_link($path) ? 'link '.readlink($path) : (is_dir($path) ? 'directory ' : hash_file('sha256', $path).' ').decoct(lstat($path)['mode']);
    }
    ksort($seen);
    return $seen;
}

$home = sys_get_temp_dir().'/preprod-test-'.bin2hex(random_bytes(6));
$root = "$home/apps/tumbleworks-preprod";
$production = "$home/apps/tumbleworks";
try {
    foreach (["$root/control", "$home/repositories/tumbleworks-preprod", "$production/control", "$production/state", "$production/releases/live/public"] as $directory) mkdir($directory, 0700, true);
    symlink("$production/releases/live", "$production/current");
    file_put_contents("$production/releases/live/public/release.txt", "live\n");
    file_put_contents("$production/control/config.json", '{"branch":"main"}');
    file_put_contents("$production/state/enabled", "enabled\n");
    $before = snapshot($production);

    copy(__DIR__.'/../../scripts/o2switch/config.example.json', "$root/control/config.json");
    configurePreprod($home, PHP_BINARY);
    $config = HostingDeployer::readJson("$root/control/config.json");
    check($config === preprodTarget($home, PHP_BINARY), 'A fresh installation must get exactly the preprod settings');
    check((fileperms("$root/control/config.json") & 0777) === 0600, 'The configuration must stay private');
    check($config['branch'] === 'develop' && $config['url'] === 'https://preprod.tumbleworks.starbugstone.com', 'Wrong branch or host');
    configurePreprod($home, PHP_BINARY);
    check(HostingDeployer::readJson("$root/control/config.json") === $config, 'A second installation must keep the settings');

    // A directory that already deploys something else is refused and left as it is.
    foreach (['branch' => 'main', 'url' => 'https://tumbleworks.starbugstone.com', 'repository_path' => "$home/repositories/tumbleworks"] as $key => $value) {
        $foreign = json_encode(array_replace($config, [$key => $value]));
        file_put_contents("$root/control/config.json", $foreign);
        try { configurePreprod($home, PHP_BINARY); $refused = false; } catch (RuntimeException) { $refused = true; }
        check($refused && file_get_contents("$root/control/config.json") === $foreign, "A different $key must be refused untouched");
    }

    $deployer = new RoutedDeployer($config);
    $current = fn (): ?string => is_link("$root/current") ? basename(readlink("$root/current")) : null;
    $green = fn (string $sha): array => ['head_sha' => $sha, 'head_branch' => 'develop', 'event' => 'push', 'status' => 'completed', 'conclusion' => 'success', 'head_repository' => ['full_name' => 'Starbugstone/Tumbleworks']];
    $deployer->sha = str_repeat('a', 40);
    $deployer->run = $green($deployer->sha);
    $deployer->command('poll');
    check($current() === null, 'Polling must start disabled');
    $deployer->command('enable');
    foreach ([
        'main CI on the same commit' => ['head_branch' => 'main'], 'CI on the retired preprod branch' => ['head_branch' => 'preprod'], 'a pull request run' => ['event' => 'pull_request'],
        'a run by hand' => ['event' => 'workflow_dispatch'], 'a failed run' => ['conclusion' => 'failure'],
        'an unfinished run' => ['status' => 'in_progress', 'conclusion' => null], 'another commit' => ['head_sha' => str_repeat('f', 40)],
        'a fork' => ['head_repository' => ['full_name' => 'someone/Tumbleworks']],
    ] as $case => $change) {
        $deployer->run = array_replace($green($deployer->sha), $change);
        $deployer->command('poll');
        check($current() === null, "$case must not deploy preprod");
    }
    $deployer->run = [];
    $deployer->command('poll');
    check($current() === null, 'A commit without a run must not deploy');

    $deployer->run = $green($deployer->sha);
    $deployer->command('poll');
    $first = $current();
    check($first !== null && str_starts_with($first, $deployer->sha), 'A green push must deploy its own commit');
    check(trim(file_get_contents("$root/current/public/release.txt")) === $first, 'release.txt must name the release');

    // An unhealthy release gives way to the one before it.
    $deployer->sha = str_repeat('b', 40);
    $deployer->run = $green($deployer->sha);
    $deployer->health = false;
    try { $deployer->command('poll'); $failed = false; } catch (RuntimeException) { $failed = true; }
    check($failed && $current() === $first, 'An unhealthy release must be rolled back');

    $deployer->sha = str_repeat('c', 40);
    $deployer->run = $green($deployer->sha);
    $deployer->health = true;
    $deployer->command('poll');
    check(str_starts_with((string) $current(), $deployer->sha), 'The next green push must deploy');
    $deployer->command('rollback', $first);
    check($current() === $first && !is_file("$root/state/enabled"), 'A rollback by hand must restore the release and pause polling');
    check(snapshot($production) === $before, 'Nothing here may touch production');
    echo "Preprod routing tests passed: own branch, host and folders, push CI gate, release marker, rollback, production untouched.\n";
} finally {
    if (is_dir($home)) HostingDeployer::removeTree($home);
}
