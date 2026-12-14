// AIRTwinPlugin module skeleton — Phase D0 scaffold.
// Responsibility: TwinWorld mirror, CityKPI HUD and TwinSync injection panels. Twin state authority stays in citylab/.
// Build/compile validation happens in the CARLA 1.0 (UE 5.8) tree on the
// Linux box (docs/ue-desktop-design.md §10 D0-1); this file only pins the
// module entry point and log category.

#include "Modules/ModuleManager.h"

DEFINE_LOG_CATEGORY_STATIC(LogAIRTwinPlugin, Log, All);

class FAIRTwinPluginModule : public IModuleInterface
{
public:
	virtual void StartupModule() override
	{
		UE_LOG(LogAIRTwinPlugin, Log, TEXT("AIRTwinPlugin started (D0 skeleton)"));
	}

	virtual void ShutdownModule() override
	{
		UE_LOG(LogAIRTwinPlugin, Log, TEXT("AIRTwinPlugin shut down"));
	}
};

IMPLEMENT_MODULE(FAIRTwinPluginModule, AIRTwinPlugin)
