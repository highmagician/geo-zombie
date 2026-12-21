import type { AppEnvironment } from './environment';

export const environment: AppEnvironment = {
  production: false,
  dataSource: 'local',
  apiBaseUrl: 'http://localhost:3000/api/v1',
  homeUrl: '../index.html',
};
