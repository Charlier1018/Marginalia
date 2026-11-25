import { protectAI } from '../server/auth';
import { importMiddleware } from '../server/deepseek';
import { apiHandler } from '../server/apiHandler';

export default protectAI(apiHandler(importMiddleware(() => process.env.DEEPSEEK_API_KEY || '')));
