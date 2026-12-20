import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts')) {
    if (!/\.\w+$/.test(specifier)) specifier += '.ts';
    else specifier = specifier.replace(/\.js$/, '.ts');
  }
  return next(specifier, context);
} });
