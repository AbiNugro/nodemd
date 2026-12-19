<script setup lang="ts">
const { index } = defineProps<{ index: number }>();
const { sin, cos, exp } = Math;
function mesh(j: number) {
    return Array.from({ length: 101 }, (_, i) => {
        const x = i * 3.6 - 20,
            y = j * 2.9;
        return [
            x,
            63 +
                y -
                62 * exp(-((x - 114 - j * 3) ** 2 / 2400 + (j - 9) ** 2 / 135)) +
                13 * sin(x / 34 + j * 0.11),
        ];
    }).join(' ');
}
function ribbon(j: number) {
    return Array.from({ length: 101 }, (_, i) => [
        i * 3.6 - 20,
        58 + sin(i * 0.096 + j * 0.055) * 32 + cos(i * 0.043 - j * 0.068) * 11 + j * 0.35,
    ]).join(' ');
}
const nodes = [3, 5, 6, 5, 3].map((n, k) =>
    Array.from({ length: n }, (_, j) => [42 + 59 * k, 52 + (j - (n - 1) / 2) * 18]),
);
</script>
<template>
    <svg
        viewBox="0 0 320 106"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        class="cover"
        :class="'cover' + index"
    >
        <g v-if="index === 1">
            <g v-for="(layer, k) in nodes.slice(1)">
                <g v-for="a in layer">
                    <line
                        v-for="b in nodes[k]"
                        :x1="a[0]"
                        :y1="a[1]"
                        :x2="b[0]"
                        :y2="b[1]"
                        stroke="currentColor"
                        stroke-width=".75"
                        opacity=".45"
                    />
                </g>
            </g>
            <circle
                v-for="p in nodes.flat()"
                :cx="p[0]"
                :cy="p[1]"
                r="3.9"
                fill="currentColor"
                stroke="#dcf7f2"
                stroke-width="1.3"
            />
        </g>
        <g v-else fill="none" stroke="currentColor" stroke-width=".75">
            <polyline v-for="j in 32" :points="index ? ribbon(j) : mesh(j)" :opacity="1 - j * 0.017" />
        </g>
    </svg>
</template>
