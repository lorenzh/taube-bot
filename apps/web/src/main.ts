import { bootstrapApplication } from '@angular/platform-browser';
import { installDefaultPolicy } from '@taube-bot/shared/trusted-types';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// Before anything writes an icon or starts a worker: under the Content Security Policy they need it.
installDefaultPolicy({ origin: location.origin });

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
