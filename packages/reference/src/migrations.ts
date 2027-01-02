import { createMigrator } from './generated/game-assets/migrate.ts'
import { currentVersion, migrationManifests } from './generated/migrations.ts'

export * from './generated/game-assets/migrate.ts'
export { currentVersion, migrationManifests } from './generated/migrations.ts'

const migrator = createMigrator(migrationManifests, currentVersion)

export const versions = migrator.versions
export const migrateRefs = migrator.migrateRefs
export const migrateJson = migrator.migrateJson
