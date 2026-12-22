export const NextResponse = { json(data, init = {}) { return { status: init.status ?? 200, data }; } };
