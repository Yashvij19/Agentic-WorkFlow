// src/utils/interpolation.ts

export function injectVariables(text: string, context: Record<string, any>): string {
  // We use a Regular Expression to find anything wrapped in double curly braces {{...}}
  return text.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
    // path will be something like "node_1.output.city" or "$input.city"
    const keys = path.trim().split('.');
    
    // We walk down the context object to find the data
    let value: any = context;
    for (const key of keys) {
      if (value === undefined || value === null) break;
      value = value[key];
    }

    // 1. Primitive scalar values (string, number, boolean)
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }

    // 2. If value is an object with a single scalar property, gracefully unwrap it (e.g. { city: "Tokyo" })
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const entries = Object.entries(value);
      if (entries.length === 1 && (typeof entries[0][1] === 'string' || typeof entries[0][1] === 'number')) {
        return String(entries[0][1]);
      }
    }

    return match;
  });
}
