import { DEFAULT_ENVIRONMENT_ID, ENVIRONMENTS, ENVIRONMENT_LIST, normalizeEnvironmentId } from './configs'
import type { EnvironmentConfig, EnvironmentId } from './types'

export { ENVIRONMENTS, ENVIRONMENT_LIST, DEFAULT_ENVIRONMENT_ID, normalizeEnvironmentId }
export type {
  ArchitectureMaterials,
  EnvironmentConfig,
  EnvironmentHandle,
  EnvironmentId,
  SceneryContext,
} from './types'

const STORAGE_KEY = 'apex-rush.environment.v1'

/** Read the initial environment from the URL (highest priority), storage, or default. */
export function resolveInitialEnvironmentId(): EnvironmentId {
  let fromUrl: string | null = null
  let fromStorage: string | null = null
  try {
    fromUrl = new URLSearchParams(window.location.search).get('env')
  } catch {
    fromUrl = null
  }
  try {
    fromStorage = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    fromStorage = null
  }
  return normalizeEnvironmentId(fromUrl) ?? normalizeEnvironmentId(fromStorage) ?? DEFAULT_ENVIRONMENT_ID
}

export function getEnvironment(id: string | null | undefined): EnvironmentConfig {
  const normalized = normalizeEnvironmentId(id) ?? DEFAULT_ENVIRONMENT_ID
  return ENVIRONMENTS[normalized]
}

/** Remember the player's choice without touching the URL. */
export function rememberEnvironment(id: EnvironmentId): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id)
  } catch {
    // Storage may be unavailable (private mode); the URL still carries the choice.
  }
}

/** Build the URL that reloads the game with the requested environment. */
export function environmentUrl(id: EnvironmentId): string {
  const url = new URL(window.location.href)
  url.searchParams.set('env', id)
  // The switcher lives in the pause menu, so reload straight back into the race.
  url.searchParams.set('play', '1')
  return url.toString()
}
