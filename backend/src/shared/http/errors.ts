/**
 * Erros de aplicação. Um service lança o erro que descreve o problema (NotFoundError, ConflictError...)
 * e o error-handler converte no status HTTP e no `code` da resposta. O service não conhece HTTP: só escolhe o tipo.
 */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message)
    this.name = new.target.name
    // Campos extras (ex.: `errors` por campo do briefing) ficam no próprio erro, como o httpError antigo fazia.
    if (extra) Object.assign(this, extra)
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, extra?: Record<string, unknown>) { super(400, message, extra) }
}
export class UnauthorizedError extends AppError {
  constructor(message = 'Não autenticado', extra?: Record<string, unknown>) { super(401, message, extra) }
}
export class ForbiddenError extends AppError {
  constructor(message = 'Acesso negado', extra?: Record<string, unknown>) { super(403, message, extra) }
}
export class NotFoundError extends AppError {
  constructor(message = 'Registro não encontrado', extra?: Record<string, unknown>) { super(404, message, extra) }
}
export class ConflictError extends AppError {
  constructor(message: string, extra?: Record<string, unknown>) { super(409, message, extra) }
}

/** Forma antiga, mantida para o código ainda não migrado. Código novo usa as classes acima. */
export function httpError(statusCode: number, message: string, extra?: Record<string, unknown>): AppError {
  return new AppError(statusCode, message, extra)
}
