import { protectAI } from '../server/auth';
import { assistantChatMiddleware } from '../server/assistantChat';
import { apiHandler } from '../server/apiHandler';

export default protectAI(apiHandler(assistantChatMiddleware(() => process.env.DEEPSEEK_API_KEY || '')));
