"""ComfyUI-IntoTheLatent-Utils — a ComfyUI custom node pack by Into The Latent.

Node classes are registered in NODE_CLASS_MAPPINGS; their friendly labels in
NODE_DISPLAY_NAME_MAPPINGS. Front-end (JS) extensions live under ``web/`` and are
served to the ComfyUI frontend via WEB_DIRECTORY.
"""

from .nodes.breeze_vendor import ensure_on_path as _ensure_breeze_on_path

# The Breeze TTS model code is vendored (vendor/breeze-tts); make it importable before any node
# module that lazily imports `breeze_models` / `breeze_infer` can run.
_ensure_breeze_on_path()

from .nodes.ideogram4_nodes import ITLIdeogram4PromptBuilder
from .nodes.ideogram4_style_wizard import ITLIdeogram4StyleWizard
from .nodes.moss_image_nodes import ITLMossImagePromptBuilder
from .nodes.moss_image_style_wizard import ITLMossImageStyleWizard
from .nodes.resolution_selector import ITLResolutionSelector
from .nodes.prompt_batch import ITLPromptBatch
from .nodes.image_batch import ITLImageBatch
from .nodes.image_edit import ITLIdeogram46ImageEdit, ITLImageEditProtect
from .nodes.save_civitai_metadata import ITLSaveCivitaiMetadata, ITLSaveCivitaiMetadataAdvanced
from .nodes.multi_image_loader import ITLMultiImageLoader, ITLMultiImageLoaderAdvanced
from .nodes.multi_audio_loader import ITLMultiAudioLoader, ITLMultiAudioLoaderAdvanced
from .nodes.multi_video_loader import ITLMultiVideoLoader, ITLMultiVideoLoaderAdvanced
from .nodes.breeze_tts_loader import ITLBreezeTTSLoader, ITLBreezeTTSUnload
from .nodes.breeze_tts_generate import (
    ITLBreezeTTSVoiceClone, ITLBreezeTTSVoiceCloneAdvanced,
    ITLBreezeTTSVoiceDesign, ITLBreezeTTSVoiceDesignAdvanced,
    ITLBreezeTTSVoiceDirection, ITLBreezeTTSVoiceDirectionAdvanced,
)
from .nodes.whisper_loader import ITLWhisperLoader
from .nodes.whisper_transcribe import ITLWhisperTranscribe

# Key MUST match each node's schema node_id.
NODE_CLASS_MAPPINGS = {
    "ITLIdeogram4PromptBuilder": ITLIdeogram4PromptBuilder,
    "ITLIdeogram4StyleWizard": ITLIdeogram4StyleWizard,
    "ITLMossImagePromptBuilder": ITLMossImagePromptBuilder,
    "ITLMossImageStyleWizard": ITLMossImageStyleWizard,
    "ITLResolutionSelector": ITLResolutionSelector,
    "ITLPromptBatch": ITLPromptBatch,
    "ITLImageBatch": ITLImageBatch,
    "ITLIdeogram46ImageEdit": ITLIdeogram46ImageEdit,
    "ITLImageEditProtect": ITLImageEditProtect,
    "ITLSaveCivitaiMetadata": ITLSaveCivitaiMetadata,
    "ITLSaveCivitaiMetadataAdvanced": ITLSaveCivitaiMetadataAdvanced,
    "ITLMultiImageLoader": ITLMultiImageLoader,
    "ITLMultiImageLoaderAdvanced": ITLMultiImageLoaderAdvanced,
    "ITLMultiAudioLoader": ITLMultiAudioLoader,
    "ITLMultiAudioLoaderAdvanced": ITLMultiAudioLoaderAdvanced,
    "ITLMultiVideoLoader": ITLMultiVideoLoader,
    "ITLMultiVideoLoaderAdvanced": ITLMultiVideoLoaderAdvanced,
    "ITLBreezeTTSLoader": ITLBreezeTTSLoader,
    "ITLBreezeTTSUnload": ITLBreezeTTSUnload,
    "ITLBreezeTTSVoiceClone": ITLBreezeTTSVoiceClone,
    "ITLBreezeTTSVoiceCloneAdvanced": ITLBreezeTTSVoiceCloneAdvanced,
    "ITLBreezeTTSVoiceDesign": ITLBreezeTTSVoiceDesign,
    "ITLBreezeTTSVoiceDesignAdvanced": ITLBreezeTTSVoiceDesignAdvanced,
    "ITLBreezeTTSVoiceDirection": ITLBreezeTTSVoiceDirection,
    "ITLBreezeTTSVoiceDirectionAdvanced": ITLBreezeTTSVoiceDirectionAdvanced,
    "ITLWhisperLoader": ITLWhisperLoader,
    "ITLWhisperTranscribe": ITLWhisperTranscribe,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "ITLIdeogram4PromptBuilder": "ITL Ideogram 4 Prompt Builder",
    "ITLIdeogram4StyleWizard": "ITL Ideogram 4 Style Wizard",
    "ITLMossImagePromptBuilder": "ITL MOSS-Image Prompt Builder",
    "ITLMossImageStyleWizard": "ITL MOSS-Image Style Wizard",
    "ITLResolutionSelector": "ITL Resolution Selector",
    "ITLPromptBatch": "ITL Prompt Batch",
    "ITLImageBatch": "ITL Image Batch",
    "ITLIdeogram46ImageEdit": "ITL Ideogram 4.6 Image Edit",
    "ITLImageEditProtect": "ITL Image Edit Protect",
    "ITLSaveCivitaiMetadata": "ITL Save Metadata (Civitai)",
    "ITLSaveCivitaiMetadataAdvanced": "ITL Save Metadata (Civitai) Advanced",
    "ITLMultiImageLoader": "ITL Multi Image Loader",
    "ITLMultiImageLoaderAdvanced": "ITL Multi Image Loader Advanced",
    "ITLMultiAudioLoader": "ITL Multi Audio Loader",
    "ITLMultiAudioLoaderAdvanced": "ITL Multi Audio Loader Advanced",
    "ITLMultiVideoLoader": "ITL Multi Video Loader",
    "ITLMultiVideoLoaderAdvanced": "ITL Multi Video Loader Advanced",
    "ITLBreezeTTSLoader": "ITL Breeze TTS Loader",
    "ITLBreezeTTSUnload": "ITL Breeze TTS Unload",
    "ITLBreezeTTSVoiceClone": "ITL Breeze TTS Voice Clone",
    "ITLBreezeTTSVoiceCloneAdvanced": "ITL Breeze TTS Voice Clone Advanced",
    "ITLBreezeTTSVoiceDesign": "ITL Breeze TTS Voice Design",
    "ITLBreezeTTSVoiceDesignAdvanced": "ITL Breeze TTS Voice Design Advanced",
    "ITLBreezeTTSVoiceDirection": "ITL Breeze TTS Voice Direction",
    "ITLBreezeTTSVoiceDirectionAdvanced": "ITL Breeze TTS Voice Direction Advanced",
    "ITLWhisperLoader": "ITL Whisper Loader",
    "ITLWhisperTranscribe": "ITL Whisper Transcribe",
}

# Folder of front-end JavaScript served to the ComfyUI client.
WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
