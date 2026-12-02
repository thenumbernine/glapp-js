local ffi = require 'ffi'
ffi.cdef[[
typedef union {
  char __size[32];
  long int __align;
} sem_t;
]]
