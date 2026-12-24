module.exports = function (api) {
    api.cache(true);
    return {
        // NativeWind (Tailwind for React Native): the jsx import source and the
        // nativewind preset are what make the `className` prop work.
        presets: [
            ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
            'nativewind/babel',
        ],
        plugins: ['react-native-reanimated/plugin'],
    };
};
