import { test } from '@japa/runner'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * `deploy/deploy.sh` (mise en production sur le VPS) : le vrai script tourne
 * avec de faux `curl`, `docker` et `flock`. Le faux `docker` journalise ses
 * appels et échoue sur ceux qui contiennent `FAIL_ON`.
 */

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const IMAGE = 'ghcr.io/malolebrin/career-transition-ai'
const OLD = 'a'.repeat(40)
const SHA = 'b'.repeat(40)

const CURL = `#!/usr/bin/env bash
echo "curl $*" >>"$CALLS"
while [ "$#" -gt 0 ]; do
  case "$1" in
    -H) sed 's/^/header /' "\${2#@}" >>"$CALLS"; shift ;;
    -o) echo '#!/bin/sh' >"$2"; echo 'echo backup >>"$CALLS"' >>"$2"; shift ;;
  esac
  shift
done
`
const DOCKER = `#!/usr/bin/env bash
echo "docker [$APP_IMAGE] $*" >>"$CALLS"
if [ -n "$FAIL_ON" ] && [[ "$*" == *"$FAIL_ON"* ]]; then exit 1; fi
case "$*" in
  *" ps -q --status running "*) [ "$RUNNING" = 1 ] && echo id ;;
  *"/health") echo '{"isHealthy":true}' ;;
esac
exit 0
`

interface DeployOptions {
  args?: string[]
  failOn?: string
  /** Une version est déjà en service. */
  running?: boolean
  override?: boolean
  token?: string
}

function deploy(options: DeployOptions = {}) {
  const { args = [SHA], failOn = '', running = true, override = false, token } = options
  const dir = mkdtempSync(join(tmpdir(), 'deploy-'))
  try {
    const [bin, stack, log] = [join(dir, 'bin'), join(dir, 'stack'), join(dir, 'calls.log')]
    mkdirSync(bin)
    mkdirSync(stack)
    const stub = (name: string, content: string) =>
      writeFileSync(join(bin, name), content, { mode: 0o755 })
    stub('curl', CURL)
    stub('docker', DOCKER)
    stub('flock', '#!/bin/sh\nexit 0\n')
    writeFileSync(join(stack, '.env'), `APP_IMAGE=${IMAGE}:${OLD}\nAPP_KEY=a b=c\n`, {
      mode: 0o600,
    })
    writeFileSync(join(stack, '.image_tag'), `${OLD}\n`)
    writeFileSync(join(stack, 'compose.yml'), 'ancien')
    writeFileSync(join(stack, 'backup.sh'), '#!/bin/sh\necho backup >>"$CALLS"\n', { mode: 0o755 })
    if (override) writeFileSync(join(stack, 'compose.vps.yml'), 'surcharge')
    if (token !== undefined) writeFileSync(join(stack, '.github_token'), token)

    const result = spawnSync('bash', [join(ROOT, 'deploy/deploy.sh'), ...args], {
      encoding: 'utf8',
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        STACK_DIR: stack,
        CALLS: log,
        FAIL_ON: failOn,
        // Le worker démarré par le déploiement tourne ensuite : seul l'état initial change.
        RUNNING: running ? '1' : '',
        HEALTH_TIMEOUT_S: '0',
      },
    })
    const read = (name: string) =>
      existsSync(join(stack, name)) ? readFileSync(join(stack, name), 'utf8') : null
    return {
      status: result.status,
      output: result.stdout + result.stderr,
      calls: existsSync(log) ? readFileSync(log, 'utf8') : '',
      env: read('.env'),
      envMode: statSync(join(stack, '.env')).mode % 0o1000,
      compose: read('compose.yml'),
      override: read('compose.vps.yml'),
      tag: read('.image_tag')?.trim(),
      previous: read('.image_tag.previous')?.trim(),
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test.group('Hygiène — deploy.sh', (group) => {
  group.each.timeout(20_000)

  test('déploie : dump, arrêt du worker, migrations, relance, puis /health', ({ assert }) => {
    const { status, calls, output, env, envMode, tag, previous } = deploy()

    assert.equal(status, 0, output)
    const steps = [
      ' pull --quiet',
      'backup\n',
      ' stop worker',
      ' run --rm -T migrate',
      ' up -d --remove-orphans',
      '/health',
    ]
    const positions = steps.map((step) => calls.indexOf(step))
    assert.notInclude(positions, -1)
    assert.deepEqual(
      [...positions].sort((a, b) => a - b),
      positions
    )
    assert.include(calls, `docker [${IMAGE}:${SHA}]`)
    // La nouvelle image est retenue, le reste du `.env` intact et toujours privé.
    assert.equal(env, `APP_KEY=a b=c\nAPP_IMAGE=${IMAGE}:${SHA}\n`)
    assert.equal(envMode, 0o600)
    assert.equal(tag, SHA)
    assert.equal(previous, OLD)
  })

  test('reprend les fichiers du dépôt au SHA demandé', ({ assert }) => {
    const { calls } = deploy()
    for (const file of ['compose.yml', 'Caddyfile', 'backup.sh']) {
      assert.include(
        calls,
        `https://api.github.com/repos/MaloLebrin/career-transition-ai/contents/deploy/${file}?ref=${SHA}`
      )
    }
  })

  test('redéployer la même version garde la cible du retour arrière', ({ assert }) => {
    const { status, tag, previous } = deploy({ args: [OLD] })
    assert.equal(status, 0)
    assert.equal(tag, OLD)
    assert.isUndefined(previous)
  })

  for (const args of [[], ['main'], ['a'.repeat(39)], [`${SHA}; id`], [SHA, 'autre']]) {
    test(`refuse les arguments ${JSON.stringify(args)}`, ({ assert }) => {
      const { status, calls } = deploy({ args })
      assert.equal(status, 1)
      assert.equal(calls, '')
    })
  }

  test('image absente : rien n’a changé', ({ assert }) => {
    const { status, calls, compose, tag, env } = deploy({ failOn: ' pull ' })
    assert.equal(status, 1)
    assert.notInclude(calls, 'stop worker')
    assert.equal(compose, 'ancien')
    assert.equal(tag, OLD)
    assert.include(env!, `APP_IMAGE=${IMAGE}:${OLD}`)
  })

  test('migrations en échec : anciens fichiers remis, worker relancé, pas de relance', ({
    assert,
  }) => {
    const { status, calls, compose, tag, env } = deploy({ failOn: ' migrate' })
    assert.equal(status, 1)
    assert.include(calls, ' start worker')
    assert.notInclude(calls, ' up -d')
    assert.equal(compose, 'ancien')
    assert.equal(tag, OLD)
    assert.include(env!, `APP_IMAGE=${IMAGE}:${OLD}`)
  })

  test('/health en échec : la version n’est pas retenue, le retour arrière est donné', ({
    assert,
  }) => {
    const { status, output, tag } = deploy({ failOn: '/health' })
    assert.equal(status, 1)
    assert.equal(tag, OLD)
    assert.include(output, `deploy.sh ${OLD}`)
  })

  test('la surcharge du VPS s’ajoute à chaque commande et n’est jamais remplacée', ({ assert }) => {
    const { calls, override } = deploy({ override: true })
    const dockerCalls = calls.split('\n').filter((line) => line.startsWith('docker '))
    assert.isTrue(dockerCalls.every((line) => line.includes('/compose.vps.yml')))
    assert.equal(override, 'surcharge')
    assert.notInclude(deploy().calls, 'compose.vps.yml')
  })

  test('le token GitHub ne passe ni par les arguments ni par la sortie', ({ assert }) => {
    const { calls, output } = deploy({ token: 'github_pat_Test123\n' })
    assert.include(calls, 'header Authorization: Bearer github_pat_Test123')
    const curlCalls = calls.split('\n').filter((line) => line.startsWith('curl '))
    assert.notInclude(curlCalls.join('\n'), 'github_pat_Test123')
    assert.notInclude(output, 'github_pat_Test123')
  })
})

test.group('Hygiène — publication et déploiement par tag', () => {
  const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')

  test('seul un push testé sur main publie une image, celle du commit testé', ({ assert }) => {
    const workflow = read('.github/workflows/docker.yml')
    // Sans ce filtre, la branche `main` d'un fork publierait son code.
    assert.include(workflow, "github.event.workflow_run.event == 'push'")
    assert.include(workflow, 'SHA: ${{ github.event.workflow_run.head_sha }}')
    assert.include(workflow, 'ref: ${{ env.SHA }}')
  })

  test('seul un tag v* déploie, dans l’environnement production', ({ assert }) => {
    const deployJob = read('.github/workflows/docker.yml').split('\n  deploy:\n')[1]
    assert.include(deployJob, "startsWith(github.ref, 'refs/tags/v')")
    assert.include(deployJob, 'environment: production')
    assert.include(deployJob, 'cancel-in-progress: false')
  })

  test('le déploiement ne se connecte qu’au serveur dont la clé est connue d’avance', ({
    assert,
  }) => {
    const deployJob = read('.github/workflows/docker.yml').split('\n  deploy:\n')[1]
    assert.include(deployJob, 'DEPLOY_KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}')
    assert.include(deployJob, 'StrictHostKeyChecking=yes')
    // Relever la clé pendant le job reviendrait à faire confiance à n'importe quel serveur.
    assert.notMatch(deployJob, /^\s*[^#\s].*ssh-keyscan/m)
  })

  test('derrière un proxy partagé : pas de Caddy, base et worker hors de son réseau', ({
    assert,
  }) => {
    const override = read('deploy/compose.vps.example.yml')
    assert.match(override, /caddy:\n\s+profiles: \[standalone\]/)
    assert.match(override, /jumpujob-app:\n\s+networks: \[default, proxy\]/)
    assert.notMatch(override, /^ {2}(postgres|worker):/m)
    // `app` existe déjà dans d'autres stacks : ce nom DNS serait partagé.
    assert.notMatch(read('deploy/compose.yml'), /^ {2}app:/m)
    assert.match(read('deploy/compose.yml'), /^name: jumpujob$/m)
  })
})
