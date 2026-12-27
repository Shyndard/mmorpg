import { buildPopulation } from '../shared/population.js'
import { spawns, monsters } from './data.js'

// Generate once per process. Each simulation owns its own live actors.
export const population = buildPopulation(spawns, monsters)
