export class ApiResponse {
  constructor(statusCode, data, message = "Success") {
    this.statusCode = statusCode;
    this.success = statusCode < 400;
    this.message = message;
    this.data = data;
  }

  // ── Factory shortcuts ────────────────────────────────────────────────────
  static ok(res, data, message = "Success") {
    return res.status(200).json(new ApiResponse(200, data, message));
  }

  static created(res, data, message = "Created") {
    return res.status(201).json(new ApiResponse(201, data, message));
  }

  static noContent(res) {
    return res.status(204).send();
  }

  // ── Paginated wrapper ────────────────────────────────────────────────────
  static paginated(res, data, pagination, message = "Success") {
    return res.status(200).json({
      success: true,
      message,
      data,
      pagination,
    });
  }
}
