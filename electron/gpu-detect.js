const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const path = require('node:path');

function selectNvidia(output) {
    const cards = output.trim().split(/\r?\n/).map(line => {
        const [uuid, name, driver, capability, memory] = line.split(/,\s*/);
        return { uuid, name, driver: parseFloat(driver), capability: Number(capability), memory: Number(memory) };
    }).filter(card => /^GPU-[\da-f-]+$/i.test(card.uuid) && card.name);
    // The CUDA 12.8 Windows build targets Turing through Blackwell.
    const card = cards.filter(gpu => gpu.capability >= 7.5 && gpu.capability <= 12.0 && gpu.driver >= 570.65)
        .sort((a, b) => b.memory - a.memory)[0];
    if (card) return { card };
    if (cards.some(gpu => gpu.capability >= 7.5 && gpu.driver < 570.65)) {
        return { note: 'Update the NVIDIA driver to 570.65 or later and check again, or use CPU.' };
    }
    return { note: 'This Windows build uses CPU on unsupported graphics cards.' };
}

async function detectGpu() {
    try {
        const tool = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe');
        const { stdout } = await promisify(execFile)(tool, [
            '--query-gpu=uuid,name,driver_version,compute_cap,memory.total', '--format=csv,noheader,nounits',
        ], { timeout: 8000, windowsHide: true });
        return selectNvidia(stdout);
    } catch {
        return { note: 'No NVIDIA driver detected. Install a current NVIDIA driver to use CUDA.' };
    }
}

module.exports = { detectGpu, selectNvidia };
