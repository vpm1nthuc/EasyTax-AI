import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
const app = initializeApp();
getAuth().projectConfigManager().getProjectConfig().then(c => console.log(c)).catch(console.error);
