import { Routes } from '@angular/router';
import { authGuard } from './shared/guards/auth.guard';
import { DiscoverPageComponent } from './components/discover-page/discover-page';
import { FriendsPageComponent } from './components/friends-page/friends-page';
import { NotebookPageComponent } from './components/notebook-page/notebook-page';
import { ProjectPageComponent } from './components/project-page/project-page';
import { LoginPageComponent } from './components/login-page/login-page';
import { PianoPageComponent } from './components/piano-page/piano-page';
import { MicroPageComponent } from './components/micro-page/micro-page';
import { NotificationsPageComponent } from './components/notifications-page/notifications-page';
import { ProfilePageComponent } from './components/profile-page/profile-page';
import { RegisterPageComponent } from './components/register-page/register-page';
import { TracksPageComponent } from './components/tracks-page/tracks-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'notebook' },
  { path: 'login', component: LoginPageComponent },
  { path: 'register', component: RegisterPageComponent },
  { path: 'profile', component: ProfilePageComponent, canActivate: [authGuard] },
  { path: 'notebook', component: NotebookPageComponent, canActivate: [authGuard] },
  { path: 'projects/:id', component: ProjectPageComponent, canActivate: [authGuard] },
  { path: 'tracks', component: TracksPageComponent, canActivate: [authGuard] },
  { path: 'discover', component: DiscoverPageComponent, canActivate: [authGuard] },
  { path: 'piano', component: PianoPageComponent, canActivate: [authGuard] },
  { path: 'micro', component: MicroPageComponent, canActivate: [authGuard] },
  { path: 'friends', component: FriendsPageComponent, canActivate: [authGuard] },
  { path: 'notifications', component: NotificationsPageComponent, canActivate: [authGuard] },
  { path: '**', redirectTo: 'notebook' },
];
