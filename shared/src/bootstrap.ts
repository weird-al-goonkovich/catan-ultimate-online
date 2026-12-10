import { registerClassicMaps } from './maps/classicMaps.js';
import { registerSeafarersMaps } from './maps/seafarersMaps.js';
import { registerScenarioMaps } from './maps/scenarioMaps.js';
import { registerExpansionModule } from './expansions/registry.js';
import { fiveSixPlayerModule } from './expansions/fiveSixPlayer.js';
import { harbormasterModule } from './expansions/harbormaster.js';
import { fishermenModule } from './expansions/fishermen.js';
import { balancedEventDeckModule } from './expansions/balancedEventDeck.js';
import { oilSpringsModule } from './expansions/oilSprings.js';
import { frenemiesModule } from './expansions/frenemies.js';
import { friendlyRobberModule } from './expansions/friendlyRobber.js';
import { seafarersModule } from './expansions/seafarers.js';
import { citiesAndKnightsModule } from './expansions/citiesAndKnights.js';
import { explorersAndPiratesModule } from './expansions/explorersAndPirates.js';
import { historicalCheopsModule, historicalGreatWallModule } from './expansions/historical.js';
import { newEnergiesModule } from './expansions/newEnergies.js';

let initialized = false;

export function initializeCatanRegistry(): void {
  if (initialized) return;
  initialized = true;

  registerClassicMaps();
  registerSeafarersMaps();
  registerScenarioMaps();

  registerExpansionModule(fiveSixPlayerModule);
  registerExpansionModule(harbormasterModule);
  registerExpansionModule(fishermenModule);
  registerExpansionModule(balancedEventDeckModule);
  registerExpansionModule(oilSpringsModule);
  registerExpansionModule(frenemiesModule);
  registerExpansionModule(friendlyRobberModule);
  registerExpansionModule(seafarersModule);
  registerExpansionModule(citiesAndKnightsModule);
  registerExpansionModule(explorersAndPiratesModule);
  registerExpansionModule(historicalCheopsModule);
  registerExpansionModule(historicalGreatWallModule);
  registerExpansionModule(newEnergiesModule);
}

initializeCatanRegistry();
