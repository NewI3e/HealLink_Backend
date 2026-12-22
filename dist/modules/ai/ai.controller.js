import { AiService } from './ai.service.js';
const chat = async (req, res, next) => {
    try {
        const body = (req.body ?? {});
        const data = await AiService.chat({
            message: body.message,
            history: body.history,
        });
        res.status(200).json({
            success: true,
            message: data.source === 'gemini'
                ? 'AI guidance generated'
                : 'AI guidance generated in limited mode',
            data,
        });
    }
    catch (error) {
        next(error);
    }
};
export const AiController = {
    chat,
};
