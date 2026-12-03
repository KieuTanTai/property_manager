import ast
import datetime
import json
import numpy as np
import redis
from pathlib import Path
from typing import Any, List

from backend.apps.core.interfaces.dataclass.cache.i_cache_param_value import ICacheParam, ICacheParamValue
from backend.apps.core.interfaces.services.cache.i_cache_service import ICacheService
from backend.apps.core.interfaces.services.cache.i_memory_pool import IMemoryPool
from backend.apps.core.interfaces.system.i_logging import ILogger
from backend.apps.utils.path_file_helper import create_path_file, delete_file_metadata_with_file_name


class RedisCacheService(ICacheService):
    def __init__(self, memory_pool: IMemoryPool, redis_client: redis.Redis, metadata_dir: Path, logger: ILogger):
        if not redis_client:
            raise ValueError("redis_client is required")
        self.redis_client = redis_client
        self.logger = logger
        self.memory_pool = memory_pool

        self.metadata_dir = metadata_dir / "cache"
        self.metadata_dir.mkdir(parents=True, exist_ok=True)
        self.pipeline = self.redis_client.pipeline()

    def set(self, input: ICacheParam, file_caller: str = "") -> Path | None:
        self.logger.info(f"Setting cache key: {input.key}", Path(__file__).name, file_caller, self.set.__name__)
        value_str = self.__convert_to_serializable(input.key, input.values, input.expire)
        self.pipeline.set(input.key, value_str, ex=input.expire)
        self.pipeline.execute()
        self.memory_pool.add_to_cache_pool(input.key, input.values, file_caller=file_caller)
        self.logger.info(f"Cache key: {input.key} set", Path(__file__).name, file_caller, self.set.__name__)
        return self.__write_metadata(input.key, value_str)

    def set_unpersisted(self, input: ICacheParam, file_caller: str = "") -> None:
        self.logger.info(f"Setting unpersisted cache key: {input.key}", Path(__file__).name, file_caller,
                         self.set_unpersisted.__name__)
        value_str = self.__convert_to_serializable(input.key, input.values, input.expire)
        self.pipeline.set(input.key, value_str, ex=input.expire)
        self.pipeline.execute()
        self.logger.info(f"Unpersisted cache key: {input.key} set", Path(__file__).name, file_caller,
                         self.set_unpersisted.__name__)

    def get(self, key: str, file_caller: str = "") -> ICacheParam | None:
        self.logger.info(f"Getting cache key: {key}", Path(__file__).name, file_caller, self.get.__name__)
        result = self.memory_pool.get_from_cache_pool(key, file_caller=file_caller)
        self.logger.info(f"Cache key: {key} retrieved with value: {result}", Path(__file__).name, file_caller,
                         self.get.__name__)
        return ICacheParam(key=key, values=result) if result is not None else None

    def load_from_file(self, key: str, file_caller: str = "") -> ICacheParam | None:
        self.logger.info(f"Loading cache key: {key} from file", Path(__file__).name, file_caller,
                         self.load_from_file.__name__)
        metadata_file_path = next(self.metadata_dir.rglob(f"{key}.json"), None)
        if not metadata_file_path:
            self.logger.warning(f"Metadata file for cache key: {key} does not exist at path: {metadata_file_path}",
                                Path(__file__).name, file_caller, self.load_from_file.__name__)
            return None
        if not metadata_file_path.exists():
            self.logger.warning(f"Metadata file for cache key: {key} does not exist at path: {metadata_file_path}",
                                Path(__file__).name, file_caller, self.load_from_file.__name__)
            return None
        with open(metadata_file_path, "r") as f:
            value_str = f.read()
        self.logger.info(f"Cache key: {key} loaded from file with value: {value_str}", Path(__file__).name, file_caller,
                         self.load_from_file.__name__)
        result = self.__convert_to_origin_type(value_str)
        if result is not None:
            self.memory_pool.add_to_cache_pool(key, result.values, file_caller=file_caller)
        return result

    def delete(self, key: str, file_caller: str = "") -> int:
        self.logger.info(f"Deleting cache key: {key}", Path(__file__).name, file_caller, self.delete.__name__)
        self.pipeline.delete(key)
        self.pipeline.execute()
        self.logger.info(f"Cache key: {key} deleted", Path(__file__).name, file_caller, self.delete.__name__)
        return delete_file_metadata_with_file_name(self.metadata_dir, key, "json", self.logger)

    def clear(self, file_caller: str = "") -> int:
        self.logger.info("Clearing all cache keys", Path(__file__).name, file_caller, self.clear.__name__)
        self.pipeline.flushall()
        self.pipeline.execute()
        self.logger.info("All cache keys cleared", Path(__file__).name, file_caller, self.clear.__name__)
        return 0

    def exists(self, key: str, file_caller: str = ""):
        self.logger.info(f"Checking if cache key exists: {key}", Path(__file__).name, file_caller, self.exists.__name__)
        result = self.redis_client.exists(key)
        self.logger.info(f"Cache key: {key} exists: {result}", Path(__file__).name, file_caller, self.exists.__name__)
        return result

    def __write_metadata(self, key: str, input_value: str) -> Path | None:
        destination_path = create_path_file(self.metadata_dir, key, "json")
        print("Cache:", destination_path)
        try:
            input_value_json = json.loads(input_value)
        except json.JSONDecodeError as e:
            self.logger.error(f"Error decoding cache value for metadata: {e}", Path(__file__).name, Path(__file__).name,
                              self.__write_metadata.__name__)
            return None
        print("Cache:", destination_path)
        with open(destination_path, "w") as f:
            json.dump(input_value_json, f, ensure_ascii=False, indent=4)
        self.logger.info(f"Metadata for cache key: {key} written to '{destination_path}'", Path(__file__).name,
                         Path(__file__).name, self.__write_metadata.__name__)
        return destination_path

    def __convert_to_serializable(self, value_key: str, value: list[ICacheParamValue],
                                  expire: int | None = None) -> str:
        return json.dumps({"key": value_key, "values": self.__normalize_value(value), "expire": expire})

    def __normalize_value(self, values: list[ICacheParamValue]):
        result = [
            {"index": int(value.index), "text_value": value.text_value} for value in values
        ]
        return result

    def __convert_to_origin_type(self, value: Any) -> ICacheParam | None:
        try:
            loads = json.loads(value) if value else None
            if loads is None:
                return None
            return ICacheParam(
                key=loads["key"],
                values=[ICacheParamValue(index=np.int64(item["index"]), text_value=item["text_value"]) for item in
                        loads["values"]]
            )
        except json.JSONDecodeError as e:
            self.logger.error(f"Error decoding cache value: {e}", Path(__file__).name, Path(__file__).name,
                              self.__convert_to_origin_type.__name__)
            return None
