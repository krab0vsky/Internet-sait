import exphbs from 'express-handlebars';

export function registerHelpers(hbs) {
  const { handlebars } = hbs;

  handlebars.registerHelper('ifCond', function (v1, operator, v2, options) {
    switch (operator) {
      case '==':   return (v1 == v2) ? options.fn(this) : options.inverse(this);
      case '===':  return (v1 === v2) ? options.fn(this) : options.inverse(this);
      case '!=':   return (v1 != v2) ? options.fn(this) : options.inverse(this);
      case '!==':  return (v1 !== v2) ? options.fn(this) : options.inverse(this);
      case '<':    return (v1 < v2) ? options.fn(this) : options.inverse(this);
      case '<=':   return (v1 <= v2) ? options.fn(this) : options.inverse(this);
      case '>':    return (v1 > v2) ? options.fn(this) : options.inverse(this);
      case '>=':   return (v1 >= v2) ? options.fn(this) : options.inverse(this);
      case '&&':   return (v1 && v2) ? options.fn(this) : options.inverse(this);
      case '||':   return (v1 || v2) ? options.fn(this) : options.inverse(this);
      default:     return options.inverse(this);
    }
  });
  
  handlebars.registerHelper('eq', (a, b) => a === b);
  handlebars.registerHelper('ne', (a, b) => a !== b);
  
  handlebars.registerHelper('formatDate', function (date) {
    if (!date) return '';
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}.${month}.${year}`;
  });
  
  handlebars.registerHelper('formatForInputDate', function (date) {
    if (!date) return '';
    const d = new Date(date);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  });
  
}

