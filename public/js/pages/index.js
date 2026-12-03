import { getCurrentUser, HOME } from '../layout.js';

const user = await getCurrentUser();
location.replace(user ? HOME[user.role] : '/login.html');
