import { createPlan } from "/home/claude/suq-ai/lib/studio/scene/director.js";
import { recordSceneVideo, diagText } from "/home/claude/suq-ai/lib/studio/scene/video.js";
import { createAudioContext } from "/home/claude/suq-ai/lib/studio/scene/audio.js";
import { buildVoiceScript } from "/home/claude/suq-ai/lib/studio/voice/script.js";
import { renderVoiceover } from "/home/claude/suq-ai/lib/studio/voice/plan.js";
import { createVoiceSession } from "/home/claude/suq-ai/lib/studio/voice/engines/index.js";
import { scriptDialect } from "/home/claude/suq-ai/lib/studio/voice/catalog.js";
window.H = { createPlan, recordSceneVideo, diagText, createAudioContext, buildVoiceScript, renderVoiceover, createVoiceSession, scriptDialect };
