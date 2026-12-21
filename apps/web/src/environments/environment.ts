export interface AppEnvironment {
  production: boolean;
  /**
   * Switch from 'local' (localStorage + OpenFreeMap client-side) to 'http'
   * to route all player state, raid sessions, map data, and preferences
   * through the backend REST API at `apiBaseUrl`.
   */
  dataSource: 'local' | 'http';
  apiBaseUrl: string;
  homeUrl: string;
}

export const environment: AppEnvironment = {
  production: true,
  dataSource: 'local',
  apiBaseUrl: '/api/v1',
  homeUrl: '../index.html',
};
