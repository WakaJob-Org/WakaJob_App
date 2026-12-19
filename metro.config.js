const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// "@/..." means "src/..." (same alias as tsconfig.json), e.g.
// import { Button } from '@/components/ui/button'. TypeScript reads the alias from
// tsconfig, but Metro (the bundler) needs it spelled out here.
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
    const target = moduleName.startsWith('@/')
        ? path.join(__dirname, 'src', moduleName.slice(2))
        : moduleName;

    return defaultResolveRequest
        ? defaultResolveRequest(context, target, platform)
        : context.resolveRequest(
              { ...context, resolveRequest: undefined },
              target,
              platform
          );
};

// global.css holds the Tailwind directives and the theme variables.
// inlineRem: 16 makes `rem` units behave like they do on the web.
module.exports = withNativeWind(config, { input: './global.css', inlineRem: 16 });
