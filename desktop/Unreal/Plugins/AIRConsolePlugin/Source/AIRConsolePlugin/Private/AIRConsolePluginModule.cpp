// AIRConsolePlugin module skeleton — Phase D0 scaffold.
// Responsibility: Desktop experiment UI: scenario configuration, playback controls, plus an embedded WebSocket service that forwards the same frame stream to the existing Web console as remote mode.
// Build/compile validation happens in the CARLA 1.0 (UE 5.8) tree on the
// Linux box (docs/ue-desktop-design.md §10 D0-1); this file only pins the
// module entry point and log category.

#include "Modules/ModuleManager.h"

DEFINE_LOG_CATEGORY_STATIC(LogAIRConsolePlugin, Log, All);

class FAIRConsolePluginModule : public IModuleInterface
{
public:
	virtual void StartupModule() override
	{
		UE_LOG(LogAIRConsolePlugin, Log, TEXT("AIRConsolePlugin started (D0 skeleton)"));
	}

	virtual void ShutdownModule() override
	{
		UE_LOG(LogAIRConsolePlugin, Log, TEXT("AIRConsolePlugin shut down"));
	}
};

IMPLEMENT_MODULE(FAIRConsolePluginModule, AIRConsolePlugin)
