<script lang="ts">
    import { onMount } from "svelte"
    import { Main } from "../../../../types/IPC/Main"
    import { requestMain, sendMain } from "../../../IPC/main"
    import { activePopup, alertMessage, os, special } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import MaterialDropdown from "../../inputs/MaterialDropdown.svelte"
    import MaterialToggleSwitch from "../../inputs/MaterialToggleSwitch.svelte"

    onMount(() => {
        requestMain(Main.GET_STORE_VALUE, { file: "config", key: "autoErrorReporting" }, (value) => {
            autoErrorReporting = value !== false
        })
        requestMain(Main.GET_STORE_VALUE, { file: "config", key: "disableHardwareAcceleration" }, (value) => {
            disableHardwareAcceleration = !!value
        })
        requestMain(Main.GET_STORE_VALUE, { file: "config", key: "standardColorOutput" }, (value) => {
            standardColorOutput = value !== false
        })
        requestMain(Main.GET_STORE_VALUE, { file: "config", key: "graphicsDevice" }, (value) => {
            graphicsDevice = value || ""
        })
        // Only shown when platform supports multi-GPU selection (e.g. Linux DRM nodes, macOS power preference)
        requestMain(Main.GET_GRAPHICS_DEVICES, undefined, (devices) => {
            graphicsDeviceOptions = [{ value: "", label: translateText("settings.auto") }, ...(devices || []).map((d) => ({ value: d.value, label: d.label || translateText(d.value === "high-performance" ? "settings.gpu_high_performance" : "settings.gpu_low_power") }))]
            graphicsDeviceSupported = (devices || []).length > 0
        })
    })

    function updateSpecial(value, key) {
        special.update((a) => {
            if (!value) delete a[key]
            else a[key] = value

            return a
        })
    }

    // auto error reporting
    let autoErrorReporting = true
    function toggleAutoErrorReporting(e: any) {
        autoErrorReporting = e.detail
        sendMain(Main.SET_STORE_VALUE, { file: "config", key: "autoErrorReporting", value: autoErrorReporting })

        alertMessage.set("settings.restart_for_change")
        activePopup.set("alert")
    }

    // hardware acceleration
    let disableHardwareAcceleration = false
    function toggleHardwareAcceleration(e: any) {
        disableHardwareAcceleration = e.detail
        sendMain(Main.SET_STORE_VALUE, { file: "config", key: "disableHardwareAcceleration", value: disableHardwareAcceleration })

        alertMessage.set("settings.restart_for_change")
        activePopup.set("alert")
    }

    // standard color output (macOS: prevents HDR/wide-gamut signal changes)
    let standardColorOutput = true
    function toggleStandardColorOutput(e: any) {
        standardColorOutput = e.detail
        sendMain(Main.SET_STORE_VALUE, { file: "config", key: "standardColorOutput", value: standardColorOutput })

        alertMessage.set("settings.restart_for_change")
        activePopup.set("alert")
    }

    // graphics device (multi-GPU; applied at next launch — see electron utils/gpu.ts)
    let graphicsDevice = ""
    let graphicsDeviceOptions: { value: string; label: string }[] = []
    let graphicsDeviceSupported = false
    function changeGraphicsDevice(e: any) {
        graphicsDevice = e.detail || ""
        sendMain(Main.SET_STORE_VALUE, { file: "config", key: "graphicsDevice", value: graphicsDevice || null })

        alertMessage.set("settings.restart_for_change")
        activePopup.set("alert")
    }
</script>

<!-- updates are disabled: AMWC MediaSuite is a customized build, FreeShow updates would replace it -->

<MaterialToggleSwitch label="settings.popup_before_close" checked={$special.showClosePopup || false} defaultValue={false} on:change={(e) => updateSpecial(e.detail, "showClosePopup")} />

<MaterialToggleSwitch label="settings.auto_error_reporting" checked={autoErrorReporting} defaultValue={true} on:change={toggleAutoErrorReporting} />

<MaterialToggleSwitch label="settings.disable_hardware_acceleration" checked={disableHardwareAcceleration} defaultValue={false} on:change={toggleHardwareAcceleration} />

{#if $os.platform === "darwin"}
    <MaterialToggleSwitch label="settings.standard_color_output" title="settings.standard_color_output_tip" checked={standardColorOutput} defaultValue={true} on:change={toggleStandardColorOutput} />
{/if}

{#if graphicsDeviceSupported}
    <MaterialDropdown label="settings.graphics_device" value={graphicsDevice} defaultValue="" options={graphicsDeviceOptions} on:change={changeGraphicsDevice} />
{/if}

<!-- Optimized mode is enabled automatically based on the memory usage -->
<!-- "optimized_mode": "Optimized mode", -->
<!-- <MaterialToggleSwitch label="settings.optimized_mode" checked={$special.optimizedMode} defaultValue={false} on:change={(e) => updateSpecial(e.detail, "optimizedMode")} /> -->
